import type { SidebarMember } from "@felis/shared";
import { expect, test } from "vitest";
import { linkMentions, splitMentions } from "./mentions.tsx";

const members = [{ handle: "moka" }] as SidebarMember[];

test("known handles become links, unknown ones and code stay as written", () => {
  expect(linkMentions("Salut @moka et @inconnu, `@moka`", members)).toBe(
    "Salut [@moka](#mention-moka) et @inconnu, `@moka`",
  );
});

test("a group's name becomes a link to it, even with a space, never inside a handle", () => {
  const groups = [
    {
      id: "g1",
      name: "Recherche",
      color: "blue" as const,
      chiefMemberId: "a",
      position: 0,
    },
    {
      id: "g2",
      name: "Nouveau groupe",
      color: "pink" as const,
      chiefMemberId: null,
      position: 1,
    },
  ];
  expect(
    linkMentions(
      "@Recherche et @Nouveau groupe, pas @Recherches ni @moka",
      members,
      groups,
    ),
  ).toBe(
    "[@Recherche](#group-g1) et [@Nouveau groupe](#group-g2), pas @Recherches ni [@moka](#mention-moka)",
  );
});

test("a text is cut around the handles it names, without losing a character", () => {
  const text = "Salut @moka, `@moka` et @inconnu\n@moka";
  const parts = splitMentions(text, members);
  expect(parts.map((part) => part.text).join("")).toBe(text);
  expect(parts.filter((part) => part.member)).toEqual([
    { start: 6, text: "@moka", member: members[0] },
    { start: 33, text: "@moka", member: members[0] },
  ]);
});
