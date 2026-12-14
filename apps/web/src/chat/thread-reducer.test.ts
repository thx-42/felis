import type { ThreadState, WorkspaceEvent } from "@felis/shared";
import { expect, test } from "vitest";
import { applyEvent, awaited, catchUp } from "./thread-reducer.ts";

const base: ThreadState = {
  messages: [],
  selfMemberId: "u1",
  origin: null,
  runs: [],
  toolCalls: [],
  cursor: 4,
};
const threadId = "t1";

function apply(event: WorkspaceEvent, state = base) {
  return applyEvent(state, threadId, event);
}

test("ignores other threads and events at or before the cursor", () => {
  const other = apply({
    seq: 9,
    type: "message.created",
    payload: { messageId: "m1", threadId: "t2" },
  });
  const old = apply({
    seq: 4,
    type: "run.started",
    payload: {
      runId: "r1",
      threadId,
      agentMemberId: "a1",
      model: "m",
    },
  });
  expect(other.state).toBe(base);
  expect(old.state).toBe(base);
  expect(other.stale || old.stale).toBe(false);
});

test("adds a run then appends streamed text and advances the cursor", () => {
  const started = apply({
    seq: 5,
    type: "run.started",
    payload: {
      runId: "r1",
      threadId,
      agentMemberId: "a1",
      model: "deepseek",
    },
  });
  const first = apply(
    {
      seq: 6,
      type: "run.text",
      payload: { runId: "r1", threadId, delta: "Bon" },
    },
    started.state,
  );
  const second = apply(
    {
      seq: 7,
      type: "run.text",
      payload: { runId: "r1", threadId, delta: "jour" },
    },
    first.state,
  );
  expect(second.state.cursor).toBe(7);
  expect(second.state.runs[0]).toMatchObject({
    id: "r1",
    status: "running",
    model: "deepseek",
    text: "Bonjour",
  });
  expect(second.stale).toBe(false);
});

test("marks every run ending and message creation as stale", () => {
  const running: ThreadState = {
    ...base,
    runs: [
      {
        id: "r1",
        agentMemberId: "a1",
        status: "running",
        model: "m",
        error: null,
        usage: null,
        startedAt: "",
        text: "",
      },
    ],
  };
  const failed = apply(
    {
      seq: 5,
      type: "run.failed",
      payload: {
        runId: "r1",
        threadId,
        messageId: null,
        status: "interrupted",
        error: "redémarrage",
      },
    },
    running,
  );
  expect(failed.state.runs[0]).toMatchObject({
    status: "interrupted",
    error: "redémarrage",
  });
  expect(failed.stale).toBe(true);

  const created = apply({
    seq: 5,
    type: "message.created",
    payload: { messageId: "m1", threadId },
  });
  expect(created.stale).toBe(true);
  expect(created.state.cursor).toBe(5);
});

const started: WorkspaceEvent = {
  seq: 5,
  type: "run.started",
  payload: { runId: "r1", threadId, agentMemberId: "a1", model: "deepseek" },
};
const delta: WorkspaceEvent = {
  seq: 6,
  type: "run.text",
  payload: { runId: "r1", threadId, delta: "Bon" },
};

test("keeps streamed text when a reload answers with an older snapshot", () => {
  const reloaded = catchUp(base, threadId, [started, delta]);
  expect(reloaded.cursor).toBe(6);
  expect(reloaded.runs).toMatchObject([{ id: "r1", text: "Bon" }]);
  const newer = { ...reloaded, cursor: 9 };
  expect(catchUp(newer, threadId, [started, delta])).toEqual(newer);
});

test("does not duplicate a run the snapshot already lists", () => {
  const listed = catchUp(base, threadId, [{ ...started, seq: 5 }]);
  const again = apply({ ...started, seq: 8 }, listed);
  expect(again.state.runs).toHaveLength(1);
});

test("pauses a run, then starts it again when it resumes", () => {
  const started = {
    seq: 5,
    type: "run.started" as const,
    payload: { runId: "r1", threadId, agentMemberId: "a1", model: "m" },
  };
  const running = apply(started).state;
  const waiting = apply(
    { seq: 6, type: "run.waiting", payload: { runId: "r1", threadId } },
    {
      ...running,
      runs: running.runs.map((run) => ({ ...run, text: "Je regarde." })),
    },
  );
  expect(waiting.stale).toBe(true);
  expect(waiting.state.runs[0]).toMatchObject({ status: "waiting", text: "" });
  const resumed = apply({ ...started, seq: 7 }, waiting.state).state;
  expect(resumed.runs).toHaveLength(1);
  expect(resumed.runs[0]?.status).toBe("running");
});

test("keeps for a reload only this thread's events, while one is loading", () => {
  const own = { ...started, seq: 5 };
  const other = {
    ...own,
    payload: { ...own.payload, threadId: "t2" },
  };
  expect(awaited(own, threadId, true)).toBe(true);
  expect(awaited(own, threadId, false)).toBe(false);
  expect(awaited(other, threadId, true)).toBe(false);
});
