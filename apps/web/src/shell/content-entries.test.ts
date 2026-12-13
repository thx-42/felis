import { expect, test } from "vitest";
import { contentEntries, contentKinds } from "./content-entries.ts";
import { matchScore } from "./search-match.ts";

const labels = Object.fromEntries(
  contentKinds.map((kind) => [kind, kind]),
) as Record<(typeof contentKinds)[number], string>;

test("finds a session by its summary and opens a card on its board", () => {
  const entries = contentEntries(
    { id: "ws", name: "Maison" },
    {
      sessions: [
        { threadId: "t1", title: "Japon", summary: "Billets du voyage." },
      ],
      tasks: [{ id: "c1", title: "Visa", boardId: "b1", boardName: "Voyage" }],
    },
    labels,
  );
  const found = entries.filter(
    (entry) => matchScore(entry.crumbs, entry.keywords, "voyage") > 0,
  );
  expect(found.map((entry) => entry.href)).toEqual([
    "/w/ws/t/t1",
    "/w/ws/tasks?board=b1&card=c1",
  ]);
});
