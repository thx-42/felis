import type { Channel, InstanceUpdate } from "@felis/shared";
import { AppError } from "../errors.ts";
import { agentsAtWork, anyoneAtWork } from "./at-work.ts";
import {
  backToIdle,
  begin,
  channelNow,
  check,
  look,
  type UpdateDeps,
  type UpdateWork,
  updatableNow,
  wait,
} from "./engine.ts";
import { updateFiles } from "./files.ts";

const firstCheckMs = 30_000;
const checkEveryMs = 6 * 60 * 60_000;
const lookEveryMs = 2_000;

async function install(work: UpdateWork, when: "now" | "idle"): Promise<void> {
  if (work.phase === "installing" || work.phase === "fetching") {
    throw new AppError("UPDATE_RUNNING", "updates:errors.running");
  }
  if (work.ready === undefined) {
    throw new AppError("UPDATE_NOT_READY", "updates:errors.notReady");
  }
  if (when === "idle" && anyoneAtWork(work.db)) wait(work, false);
  else await begin(work, work.ready);
}

async function stateFor(
  work: UpdateWork,
  userId: string,
): Promise<InstanceUpdate> {
  const { auto, seen, installing } = await work.files.settings();
  const outcome = await work.files.outcome();
  const { named, others } = await agentsAtWork(work.db, userId);
  const { ready, current } = work;
  return {
    current,
    updatable: (await updatableNow(work)) ?? "yes",
    channel: await channelNow(work),
    auto,
    next: ready
      ? { version: ready.version, highlights: ready.highlights }
      : null,
    phase: work.phase,
    working: named,
    othersWorking: others,
    highlights: installing?.version === current ? installing.highlights : [],
    outcome: outcome && outcome.at !== seen ? outcome : null,
  };
}

/** What was ready belongs to the other channel: it is dropped and looked for. */
async function setChannel(work: UpdateWork, channel: Channel): Promise<void> {
  if (work.phase === "installing") {
    throw new AppError("UPDATE_RUNNING", "updates:errors.running");
  }
  await work.files.change({ channel });
  if (work.phase === "waiting") backToIdle(work);
  work.ready = undefined;
  void check(work).catch((error: unknown) =>
    work.logger?.warn({ err: error }, "No update could be fetched"),
  );
}

/** Looks for versions every six hours, and at what may start every two seconds. */
function start(work: UpdateWork): void {
  const quietly = (what: string, step: (work: UpdateWork) => Promise<void>) => {
    return () =>
      void step(work).catch((error: unknown) =>
        work.logger?.warn({ err: error }, what),
      );
  };
  const checking = quietly("No update could be fetched", check);
  setTimeout(checking, firstCheckMs).unref();
  setInterval(checking, checkEveryMs).unref();
  const looking = quietly("The update could not start", look);
  setInterval(looking, lookEveryMs).unref();
}

/**
 * felis's own updates (D-237): finds a version, has it downloaded, then
 * installs it at once, once no agent works, or by itself at night.
 */
export function createUpdates(deps: UpdateDeps) {
  const work: UpdateWork = {
    ...deps,
    now: deps.now ?? (() => new Date()),
    files: updateFiles(deps.dataDir),
    phase: "idle",
    ready: undefined,
    updatable: undefined,
    byItself: false,
    installingSince: undefined,
  };
  return {
    check: () => check(work),
    look: () => look(work),
    install: (when: "now" | "idle") => install(work, when),
    /** Stops waiting; an installation that began is not stopped. */
    cancel(): void {
      if (work.phase === "waiting") backToIdle(work);
    },
    setChannel: (channel: Channel) => setChannel(work, channel),
    async setAuto(auto: boolean): Promise<void> {
      await work.files.change({ auto });
      if (!auto && work.byItself && work.phase === "waiting") backToIdle(work);
    },
    /** The last outcome was read: it is not shown again. */
    async dismiss(): Promise<void> {
      const seen = (await work.files.outcome())?.at;
      if (seen !== undefined) await work.files.change({ seen });
    },
    stateFor: (userId: string) => stateFor(work, userId),
    start: () => start(work),
  };
}

export type Updates = ReturnType<typeof createUpdates>;
