import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import { readMentions } from "../chat/mentions.ts";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { nextClockTime } from "../proactive/schedule-times.ts";
import { type AcceptDeps, createAccepting } from "./accept.ts";
import { openQuestion } from "./question.ts";
import { type RepresentDeps, readSpace, unreadBy } from "./read-space.ts";
import { type FollowedPlace, followedPlaces } from "./store.ts";
import type { Said } from "./talk.ts";

const minute = 60_000;
const everyMs = 30_000;
/** A conversation still going on is read once it pauses. */
const quietMs = 2 * minute;
const directQuietMs = 45_000;
/** At most one reading per half hour, unless the owner is asked something. */
const liveEveryMs = 30 * minute;
/** One that never pauses is read anyway. */
const longestWaitMs = 60 * minute;
const retryMs = 10 * minute;

const clocks = { morning: ["07:00"], twice: ["07:00", "18:00"] } as const;

/** The owner is named, or one of their messages is answered. */
function callsOwner(db: Database, place: FollowedPlace, one: Said): boolean {
  if (one.authorMemberId === place.ownerMemberId) return false;
  if (openQuestion(db, place, one.threadId) === one.id) return true;
  if (readMentions(one.mentions).members.includes(place.ownerMemberId)) {
    return true;
  }
  if (one.replyToId === null) return false;
  const answered = db
    .select({ author: message.authorMemberId })
    .from(message)
    .where(eq(message.id, one.replyToId))
    .get();
  return answered?.author === place.ownerMemberId;
}

/** Whether it is time to read what is new in a workspace. */
export function isDue(
  db: Database,
  place: FollowedPlace,
  fresh: readonly Said[],
  now: Date,
): boolean {
  const last = fresh.at(-1);
  // What the two of them wrote is no news to the owner.
  const both = [place.ownerMemberId, place.agentMemberId];
  if (!last || fresh.every((one) => both.includes(one.authorMemberId))) {
    return false;
  }
  const quiet = now.getTime() - last.createdAt.getTime();
  // Someone calls the owner: a reply or an alert does not wait for the report.
  if (
    (place.level !== "report" || place.alerts) &&
    quiet >= directQuietMs &&
    fresh.some((one) => callsOwner(db, place, one))
  ) {
    return true;
  }
  if (place.readAt === null) return true;
  if (place.rhythm !== "live") {
    const { readAt, timezone } = place;
    return clocks[place.rhythm].some(
      (clock) => nextClockTime(clock, timezone, readAt) <= now,
    );
  }
  const since = now.getTime() - place.readAt.getTime();
  return (since >= liveEveryMs && quiet >= quietMs) || since >= longestWaitMs;
}

type WatchDeps = RepresentDeps &
  AcceptDeps & {
    logger: Pick<Logger, "warn">;
    held?: (() => boolean) | undefined;
  };

/** Reads the workspaces of everyone who chose a representative, in turn. */
export function createRepresentatives(deps: WatchDeps) {
  const retryAt = new Map<string, number>();
  const accept = createAccepting(deps);
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  async function tick(now = new Date()): Promise<void> {
    if (running || deps.held?.()) return;
    running = true;
    try {
      for (const place of followedPlaces(deps.db)) {
        await accept(place, now);
        const key = `${place.userId}:${place.workspaceId}`;
        if ((retryAt.get(key) ?? 0) > now.getTime()) continue;
        const fresh = unreadBy(deps.db, place, now);
        if (!isDue(deps.db, place, fresh, now)) continue;
        try {
          await readSpace(deps, place, fresh, now);
          retryAt.delete(key);
        } catch (err) {
          retryAt.set(key, now.getTime() + retryMs);
          deps.logger.warn(
            { err, workspaceId: place.workspaceId },
            "representative reading failed",
          );
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    tick,
    start(): void {
      timer ??= setInterval(() => {
        void tick().catch((err: unknown) => {
          deps.logger.warn({ err }, "representative tick failed");
        });
      }, everyMs);
      timer.unref();
    },
    stop(): void {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
