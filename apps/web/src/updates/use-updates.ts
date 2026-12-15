import type { Highlight, UpdateState, WorkingAgent } from "@felis/shared";
import {
  useAppUpdate,
  useInstanceActions,
  useInstanceUpdate,
} from "./queries.ts";

export type NextVersion = { version: string; highlights: Highlight[] };

const nobody: WorkingAgent[] = [];

/** The Mac app's next version, when it does not come with its instance's. */
export function readyAlone(state: UpdateState | undefined): NextVersion | null {
  if (!state || state.withInstance || state.next?.state !== "ready")
    return null;
  return state.next;
}

/**
 * One version to the person, whatever has to change: the instance when they
 * administer it, the Mac app around it otherwise (D-237).
 */
export function useUpdates() {
  const instance = useInstanceUpdate().data ?? undefined;
  const app = useAppUpdate();
  const actions = useInstanceActions();
  const appNext = readyAlone(app.state);
  const next: NextVersion | null = instance?.next ?? appNext;
  /** Only the app is behind: the instance and its agents go on. */
  const appOnly = !instance?.next && appNext !== null;
  return {
    next,
    phase: instance?.phase ?? "idle",
    working: appOnly ? nobody : (instance?.working ?? nobody),
    othersWorking: appOnly ? 0 : (instance?.othersWorking ?? 0),
    failed: actions.failed || app.failed,
    install(when: "now" | "idle") {
      if (appOnly) app.install();
      else actions.install(when);
    },
    cancel: actions.cancel,
  };
}

export type UpdatesView = ReturnType<typeof useUpdates>;
