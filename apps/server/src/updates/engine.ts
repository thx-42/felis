import {
  type Channel,
  channelOf,
  type Updatable,
  type UpdatePhase,
} from "@felis/shared";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { anyoneAtWork } from "./at-work.ts";
import type { updateFiles } from "./files.ts";
import type { Hold } from "./hold.ts";
import { isNight } from "./night.ts";
import type { ReadyRelease, UpdateSource } from "./source.ts";

export type UpdateDeps = {
  db: Database;
  dataDir: string;
  /** This felis's version; "dev" when it was not released. */
  current: string;
  source: UpdateSource;
  hold: Hold;
  logger?: Logger | undefined;
  now?: () => Date;
};

/** The service's dependencies, and where it stands. */
export type UpdateWork = UpdateDeps & {
  now: () => Date;
  files: ReturnType<typeof updateFiles>;
  phase: UpdatePhase;
  ready: ReadyRelease | undefined;
  /** Undefined until whoever replaces felis has answered. */
  updatable: Updatable | undefined;
  /** Waiting because it is night, not because someone asked. */
  byItself: boolean;
  installingSince: Date | undefined;
};

/** Undefined while whoever replaces felis is not there yet, as after a restart. */
export async function updatableNow(
  work: UpdateWork,
): Promise<Updatable | undefined> {
  try {
    work.updatable ??= await work.source.updatable();
  } catch (error) {
    // A transient failure: leave it unset so the next look tries again.
    work.logger?.warn({ err: error }, "The spawner cannot tell if it updates");
  }
  return work.updatable;
}

/** The spawner joins a few seconds after felis: someone who asks waits for it. */
async function updatableSoon(work: UpdateWork): Promise<Updatable | undefined> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const updatable = await updatableNow(work);
    if (updatable !== undefined) return updatable;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return undefined;
}

export function backToIdle(work: UpdateWork): void {
  work.phase = "idle";
  work.byItself = false;
  work.installingSince = undefined;
  work.hold.release();
}

/** The one chosen, or else the one the running version was built on. */
export async function channelNow(work: UpdateWork): Promise<Channel> {
  return (await work.files.settings()).channel ?? channelOf(work.current);
}

/** Finds a later version and has it downloaded. */
export async function check(work: UpdateWork): Promise<void> {
  if (work.phase !== "idle") return;
  work.phase = "fetching";
  try {
    // It may have changed since: an unpinned tag, a spawner back.
    work.updatable = undefined;
    const updatable = await updatableSoon(work);
    if (updatable === undefined) {
      throw new AppError("UPDATE_NOT_READY", "updates:errors.starting");
    }
    if (updatable !== "yes") return;
    for (;;) {
      const channel = await channelNow(work);
      const found = await work.source.fetchLater(work.current, channel);
      // Another channel may have been chosen during the download: look there.
      if (channel === (await channelNow(work))) {
        work.ready = found ?? work.ready;
        return;
      }
    }
  } finally {
    stopFetching(work);
  }
}

/** Meanwhile, the version already there may have been asked for. */
function stopFetching(work: UpdateWork): void {
  if (work.phase === "fetching") work.phase = "idle";
}

export async function begin(
  work: UpdateWork,
  ready: ReadyRelease,
): Promise<void> {
  work.phase = "installing";
  work.installingSince = work.now();
  work.hold.start();
  try {
    const { version, highlights } = ready;
    await work.files.change({ installing: { version, highlights } });
    work.logger?.info({ version }, "Installing the update");
    await ready.install();
  } catch (error) {
    backToIdle(work);
    throw error;
  }
}

/** Nothing new starts by itself until the agents at work are done. */
export function wait(work: UpdateWork, byItself: boolean): void {
  work.phase = "waiting";
  work.byItself = byItself;
  work.hold.start();
}

/** It was given up before felis was stopped, for want of room. */
async function noticeGivenUp(work: UpdateWork): Promise<void> {
  const outcome = await work.files.outcome();
  const since = work.installingSince;
  if (since && outcome && !outcome.ok && new Date(outcome.at) >= since) {
    backToIdle(work);
  }
}

async function mayStartAlone(
  work: UpdateWork,
  ready: ReadyRelease,
): Promise<boolean> {
  if (!isNight(work.db, work.now())) return false;
  if (!(await work.files.settings()).auto) return false;
  const last = await work.files.outcome();
  // A version that failed once waits for someone to try it again.
  return last === undefined || last.ok || last.version !== ready.version;
}

/** One look at what may go on, every two seconds. */
export async function look(work: UpdateWork): Promise<void> {
  if (work.phase === "installing") return noticeGivenUp(work);
  const { ready } = work;
  if (ready === undefined) return;
  if (work.phase === "idle" && (await mayStartAlone(work, ready))) {
    if (isIdle(work)) wait(work, true);
  }
  if (work.phase !== "waiting") return;
  if (work.byItself && !isNight(work.db, work.now())) return backToIdle(work);
  if (!anyoneAtWork(work.db)) await begin(work, ready);
}

/** Read again after a pause: someone may have clicked during it. */
const isIdle = (work: UpdateWork): boolean => work.phase === "idle";
