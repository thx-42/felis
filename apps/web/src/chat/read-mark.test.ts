import { expect, test } from "vitest";
import { readWithoutReply } from "./read-mark.ts";

type State = Parameters<typeof readWithoutReply>[0];

const at = (minute: number) => `2026-03-14T09:0${minute}:00.000Z`;
const state = (author: string, run: { status: string; minute: number }) =>
  ({
    selfMemberId: "me",
    messages: [{ id: "m1", authorMemberId: author, createdAt: at(1) }],
    runs: [{ id: "r1", status: run.status, startedAt: at(run.minute) }],
  }) as unknown as State;

test("only a turn finished on one's last message says it was read", () => {
  const done = { status: "done", minute: 2 };
  expect(readWithoutReply(state("me", done))).toBe(true);
  expect(readWithoutReply(state("minou", done))).toBe(false);
  expect(readWithoutReply(state("me", { ...done, minute: 0 }))).toBe(false);
  expect(readWithoutReply(state("me", { ...done, status: "running" }))).toBe(
    false,
  );
});
