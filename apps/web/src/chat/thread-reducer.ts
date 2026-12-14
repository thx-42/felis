import type { Run, ThreadState, WorkspaceEvent } from "@felis/shared";

export type ApplyEventResult = { state: ThreadState; stale: boolean };

function replaceRun(
  state: ThreadState,
  runId: string,
  update: (run: Run) => Run,
): ThreadState {
  return {
    ...state,
    runs: state.runs.map((run) => (run.id === runId ? update(run) : run)),
  };
}

/** The snapshot may already list a run whose start event is still to come. */
function startRun(state: ThreadState, started: Run): ThreadState {
  if (!state.runs.some((run) => run.id === started.id)) {
    return { ...state, runs: [...state.runs, started] };
  }
  // A waiting run that resumes starts again.
  return replaceRun(state, started.id, (run) => ({
    ...run,
    status: "running",
    model: started.model,
  }));
}

function applyRunEvent(
  state: ThreadState,
  event: WorkspaceEvent,
): ApplyEventResult {
  switch (event.type) {
    case "run.started":
      return {
        state: startRun(state, {
          id: event.payload.runId,
          agentMemberId: event.payload.agentMemberId,
          status: "running",
          model: event.payload.model,
          error: null,
          usage: null,
          startedAt: "",
          text: "",
        }),
        stale: false,
      };
    case "run.text":
      return {
        state: replaceRun(state, event.payload.runId, (run) => ({
          ...run,
          text: run.text + event.payload.delta,
          doing: "writing",
        })),
        stale: false,
      };
    case "run.activity":
      return {
        state: replaceRun(state, event.payload.runId, (run) => ({
          ...run,
          doing: event.payload.tool,
        })),
        stale: false,
      };
    case "run.waiting":
      // Its text so far became a message, which the reload brings.
      return {
        state: replaceRun(state, event.payload.runId, (run) => ({
          ...run,
          status: "waiting",
          text: "",
        })),
        stale: true,
      };
    case "tool.updated":
      return { state, stale: true };
    case "run.finished":
      return {
        state: replaceRun(state, event.payload.runId, (run) => ({
          ...run,
          status: event.payload.status,
        })),
        stale: true,
      };
    case "run.failed":
      return {
        state: replaceRun(state, event.payload.runId, (run) => ({
          ...run,
          status: event.payload.status,
          error: event.payload.error,
        })),
        stale: true,
      };
    default:
      return { state, stale: false };
  }
}

/**
 * Folds one workspace event into the loaded thread state.
 * Events from other threads and events already covered by the cursor are ignored.
 * `stale` asks the caller to reload the authoritative state from the server.
 */
export function applyEvent(
  state: ThreadState,
  threadId: string,
  event: WorkspaceEvent,
): ApplyEventResult {
  if (
    !("threadId" in event.payload) ||
    event.payload.threadId !== threadId ||
    event.seq <= state.cursor
  ) {
    return { state, stale: false };
  }
  const next: ThreadState = { ...state, cursor: event.seq };
  if (event.type === "message.created" || event.type === "message.deleted") {
    return { state: next, stale: true };
  }
  if (event.type === "thread.created") return { state: next, stale: false };
  return applyRunEvent(next, event);
}

/**
 * Replays on a freshly loaded snapshot the events the stream delivered while it
 * was in flight: the stream never sends them twice.
 */
export function catchUp(
  snapshot: ThreadState,
  threadId: string,
  received: readonly WorkspaceEvent[],
): ThreadState {
  return received.reduce(
    (state, event) => applyEvent(state, threadId, event).state,
    snapshot,
  );
}

/**
 * What `catchUp` will need: this thread's events, while a load is in flight.
 * Kept otherwise, the whole workspace's stream would pile up in the tab.
 */
export function awaited(
  event: WorkspaceEvent,
  threadId: string,
  loading: boolean,
): boolean {
  return (
    loading &&
    "threadId" in event.payload &&
    event.payload.threadId === threadId
  );
}
