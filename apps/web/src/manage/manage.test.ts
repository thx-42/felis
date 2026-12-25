import {
  defaultForThem,
  type Role,
  type RoleRights,
  type RoomSettings,
  type SidebarMember,
} from "@felis/shared";
import { expect, test } from "vitest";
import { i18n } from "../i18n/i18n.ts";
import { membersFound } from "./members-page.tsx";
import type { People } from "./queries.ts";
import { roleEntries } from "./role-menu.tsx";
import { stepFor } from "./role-stairs.tsx";
import { closedEntry, problemOf, withRight } from "./room-draft.ts";
import { sectionsFor } from "./workspace-sections.ts";

const person = (id: string, kind: "human" | "agent") =>
  ({ id, kind, handle: id, displayName: id }) as SidebarMember;
const role = (
  id: string,
  memberIds: string[],
  rights: Partial<RoleRights> = {},
  team: Partial<Role> = {},
): Role => ({
  id,
  name: id,
  color: "blue",
  team: false,
  locked: false,
  chiefMemberId: null,
  rights: {
    workspace: false,
    agents: false,
    roles: false,
    rooms: false,
    ...rights,
  },
  chiefMay: { create: "ask", update: "ask", delete: "ask" },
  forThem: defaultForThem,
  memberIds,
  ...team,
});
const members = [
  person("leo", "human"),
  person("camille", "human"),
  person("nox", "agent"),
  person("milo", "agent"),
];
const as = (self: string, roles: Role[]): People => ({
  self,
  members,
  book: {
    roles,
    members: members.map(({ id, kind }) => ({
      id,
      owner: id === "leo",
      agent: kind === "agent",
    })),
  },
  nameOf: (id) => id ?? "",
});
const roles = [
  role("Responsables", ["camille"], { roles: true }),
  role("Dev", ["nox"], {}, { team: true, chiefMemberId: "nox" }),
  role("Design", ["milo"], {}, { team: true, chiefMemberId: "milo" }),
  role("Salons", [], { rooms: true }),
];
const room: RoomSettings = {
  name: "dépenses",
  description: "",
  categoryId: null,
  principal: { kind: "team", id: "Dev" },
  entry: null,
  grants: [],
};

test("a member's menu offers the roles one may give, and says what else moves", () => {
  const t = i18n.getFixedT("fr", "manage");
  const given: unknown[] = [];
  const menu = roleEntries(
    t,
    as("camille", roles),
    person("nox", "agent"),
    (...one) => given.push(one),
  );
  expect(
    menu.map(({ label, checked, hint }) => [label, checked, hint]),
  ).toEqual([
    ["Dev", true, undefined],
    ["Design", false, "Quittera l’équipe Dev"],
  ]);
  menu[1]?.onSelect();
  expect(given).toEqual([["Design", true]]);
  // Someone without the right sees what is held, and cannot touch it.
  const seen = roleEntries(
    t,
    as("nox", roles),
    person("camille", "human"),
    () => undefined,
  );
  expect(seen).toMatchObject([{ label: "Responsables", disabled: true }]);
});

test("a role moves one step, never to one's own rank nor when locked", () => {
  const people = as("camille", roles);
  const at = (index: number) => roles[index] as Role;
  expect(stepFor(people, at(1), -1)).toBeUndefined();
  expect(stepFor(people, at(2), -1)).toBe("Dev");
  expect(stepFor(people, at(1), 1)).toBe("Salons");
  expect(stepFor(people, at(2), 1)).toBeNull();
  expect(stepFor(people, at(3), 1)).toBeUndefined();
  expect(stepFor(people, { ...at(2), locked: true }, 1)).toBeUndefined();
});

test("the members are found by name or role, the highest first", () => {
  const ids = (kind: "all" | "agent", text: string) =>
    membersFound(as("leo", roles), kind, text).map(({ id }) => id);
  expect(ids("all", "")).toEqual(["leo", "camille", "nox", "milo"]);
  expect(ids("all", "respons")).toEqual(["camille"]);
  expect(ids("agent", "camille")).toEqual([]);
});

test("the settings show only the pages one's roles open, Gateway and the log for all", () => {
  const { book } = as("camille", roles);
  const forAll = ["gateway", "activity"];
  expect(sectionsFor(book, "camille")).toEqual(["members", "roles", ...forAll]);
  expect(sectionsFor(book, "milo")).toEqual(forAll);
  expect(sectionsFor(book, "leo")).toHaveLength(12);
});

test("closing a room keeps its answering team and oneself inside", () => {
  const entry = closedEntry(as("camille", roles), room.principal);
  expect(entry).toEqual({ memberIds: ["camille"], roleIds: ["Dev"] });
  expect(problemOf(as("camille", roles), { ...room, entry })).toBeUndefined();
});

test("says before saving that the answering agent could not write any more", () => {
  const people = as("leo", roles);
  const mute = withRight([], { kind: "group", id: "Dev" }, { write: false });
  expect(mute).toEqual([
    { kind: "group", id: "Dev", write: false, upload: true, manage: false },
  ]);
  expect(problemOf(people, { ...room, grants: mute })).toBe("answererMute");
  expect(problemOf(people, { ...room, name: "  " })).toBe("nameless");
  expect(problemOf(people, { ...room, principal: null })).toBeUndefined();
});
