import { expect, test } from "vitest";
import type { Role, RoleBook, RoleRights } from "./role.ts";
import type { RoomGrant } from "./room.ts";
import { entersRoom, rightsInRoom } from "./room-rules.ts";

const role = (id: string, memberIds: string[], rights?: Partial<RoleRights>) =>
  ({
    id,
    team: false,
    memberIds,
    rights: {
      workspace: false,
      agents: false,
      roles: false,
      rooms: false,
      ...rights,
    },
  }) as Role;
const book: RoleBook = {
  roles: [
    role("guards", ["camille"], { rooms: true }),
    role("dev", ["nox", "milo"]),
    role("design", ["milo"]),
  ],
  members: ["leo", "camille", "nox", "milo", "hugo"].map((id) => ({
    id,
    owner: id === "leo",
    agent: id === "nox" || id === "milo",
  })),
};
const grant = (kind: RoomGrant["kind"], id: string, letters: string) => ({
  kind,
  id,
  write: letters.includes("w"),
  upload: letters.includes("u"),
  manage: letters.includes("m"),
});
const letters = (room: Parameters<typeof rightsInRoom>[1], id: string) => {
  const { write, upload, manage } = rightsInRoom(book, room, id);
  return `${write ? "w" : ""}${upload ? "u" : ""}${manage ? "m" : ""}`;
};

test("a private room lets in those named, their roles, and who manages rooms", () => {
  const entry = { memberIds: ["hugo"], roleIds: ["design"] };
  const inside = book.members
    .filter(({ id }) => entersRoom(book, entry, id))
    .map(({ id }) => id);
  expect(inside).toEqual(["leo", "camille", "milo", "hugo"]);
  expect(entersRoom(book, null, "nox")).toBe(true);
});

test("one's own row, then one's roles added up, then everyone's", () => {
  const room = {
    entry: null,
    grants: [
      grant("role", "everyone", "w"),
      grant("group", "dev", "u"),
      grant("group", "design", "m"),
      grant("member", "nox", ""),
    ],
  };
  expect(letters(room, "hugo")).toBe("w");
  expect(letters(room, "milo")).toBe("um");
  expect(letters(room, "nox")).toBe("");
  expect(letters(room, "leo")).toBe("wum");
  expect(letters({ entry: null, grants: [] }, "hugo")).toBe("wu");
  const closed = { ...room, entry: { memberIds: [], roleIds: [] } };
  expect(letters(closed, "hugo")).toBe("");
});
