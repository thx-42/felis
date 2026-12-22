import type { ProjectState } from "@felis/shared";

export type AwakeOutcome = "ready" | "failed" | "timeout";

/** How long a project may take to start: an image or a VM may come first. */
const patience = 10 * 60_000;
const pace = 2000;
/** How long a repository someone else is fetching is waited for: past it, one tries. */
const fetching = 60_000;

/**
 * Turns a project on if it is off and waits until one can work in it: its
 * environment runs and its repository is there. Starting it ourselves answers
 * once the repository is there. An environment that falls back to « off » or
 * « error » on the way has failed.
 */
export async function awake({
  read,
  start,
  prepared,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
}: {
  read: () => Promise<ProjectState>;
  start: () => Promise<unknown>;
  /** Whether the repository is there; asked when someone else started it. */
  prepared?: (() => Promise<boolean>) | undefined;
  pause?: (ms: number) => Promise<unknown>;
  now?: () => number;
}): Promise<AwakeOutcome> {
  const until = now() + patience;
  let asked = false;
  let runsSince: number | undefined;
  while (now() < until) {
    const state = await read();
    if (state === "archived") return "failed";
    if (state === "running") {
      runsSince ??= now();
      if (asked || prepared === undefined || (await prepared())) return "ready";
      if (now() - runsSince >= fetching) return "ready";
    } else if (state === "stopped" || state === "error") {
      if (asked) return "failed";
      await start();
      asked = true;
    }
    await pause(pace);
  }
  return "timeout";
}
