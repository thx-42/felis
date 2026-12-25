import { expect, test } from "vitest";
import { inputOf, newDraft, withStart } from "./event-draft.ts";

const day = new Date(2026, 11, 10);

test("a new event starts at nine, or at the next hour once past it", () => {
  expect(newDraft(day, new Date(2026, 11, 1)).start).toBe("2026-12-10T09:00");
  expect(newDraft(day, new Date(2026, 11, 10, 14, 20)).start).toBe(
    "2026-12-10T15:00",
  );
});

test("moving the start keeps the length", () => {
  const draft = newDraft(day, new Date(2026, 11, 1));
  expect(withStart(draft, "2026-12-12T18:30").end).toBe("2026-12-12T19:30");
});

test("nothing is sent until title, description and agent are there", () => {
  const draft = newDraft(day, new Date(2026, 11, 1));
  expect(inputOf(draft)).toBeUndefined();
  const full = {
    ...draft,
    title: "Revue",
    description: "Fais la revue.",
    agentMemberId: "m1",
  };
  expect(inputOf(full)?.start).toBe(new Date(2026, 11, 10, 9).toISOString());
  expect(inputOf({ ...full, end: full.start })).toBeUndefined();
  const placed = inputOf({
    ...full,
    location: "https://meet.example.test/revue",
    participants: ["m1", "m2"],
  });
  expect(placed).toMatchObject({
    location: "https://meet.example.test/revue",
    participants: ["m1", "m2"],
  });
});
