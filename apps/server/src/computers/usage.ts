import type { ComputerUsage, SeatUsage } from "@felis/shared";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { computerUsage, member, workspace } from "../db/schema.ts";
import { type AgentSeat, seatsIn } from "./agent-seats.ts";
import { type Context, computerRow, NO_USAGE } from "./context.ts";
import { recheck } from "./states.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEPT_DAYS = 28;
/** A sample counts for this long at most: past it, felis was off or asleep. */
const LONGEST_MS = 60_000;
const MIB = 1024 * 1024;

function dayIn(timezone: string, at: number): string {
  // The Canadian English form is the ISO one.
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(at);
}

function timezoneOf(db: Database, workspaceId: string): string {
  const found = db
    .select({ timezone: workspace.timezone })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .get();
  return found?.timezone ?? "UTC";
}

type Added = Omit<typeof computerUsage.$inferInsert, "memberId" | "day">;

function add(db: Database, memberId: string, day: string, more: Added): void {
  const column = (name: keyof Added) =>
    sql`${computerUsage[name]} + ${more[name]}`;
  db.insert(computerUsage)
    .values({ memberId, day, ...more })
    .onConflictDoUpdate({
      target: [computerUsage.memberId, computerUsage.day],
      set: {
        activeMs: column("activeMs"),
        browserMs: column("browserMs"),
        awakeMs: column("awakeMs"),
        cpuMs: column("cpuMs"),
        memoryMbSeconds: column("memoryMbSeconds"),
      },
    })
    .run();
}

/**
 * Processor time since the last sample; processes that ended take theirs away.
 * Without one, felis just started: what they took until now was counted then.
 */
function cpuSince(before: Pick<SeatUsage, "cpuMs">, now: SeatUsage): number {
  return Math.max(0, now.cpuMs - before.cpuMs);
}

function record(
  context: Context,
  seat: AgentSeat,
  usage: SeatUsage | undefined,
  at: { day: string; elapsed: number },
): void {
  const { elapsed } = at;
  const active =
    seat.memberId !== null &&
    context.leases.heldBy(seat.memberId) === seat.computerId;
  const before = context.samples.get(seat.id);
  context.samples.set(seat.id, usage ?? NO_USAGE);
  if (seat.memberId === null || (!active && !usage)) return;
  add(context.db, seat.memberId, at.day, {
    activeMs: active ? elapsed : 0,
    browserMs: active && usage?.browser ? elapsed : 0,
    awakeMs: usage ? elapsed : 0,
    cpuMs: usage ? cpuSince(before ?? usage, usage) : 0,
    memoryMbSeconds: usage
      ? Math.round(((usage.memoryBytes / MIB) * elapsed) / 1000)
      : 0,
  });
}

async function sample(
  context: Context,
  computerId: string,
  at: { now: number; elapsed: number },
): Promise<void> {
  const row = computerRow(context.db, computerId);
  if (!row) return;
  const { seats } = await context.link.request({
    type: "computer.usage",
    computerId,
  });
  const day = dayIn(timezoneOf(context.db, row.workspaceId), at.now);
  for (const seat of seatsIn(context.db, computerId)) {
    const usage = seats.find((entry) => entry.seat === seat.number);
    record(context, seat, usage, { day, elapsed: at.elapsed });
  }
}

/**
 * Reads what each agent of the running computers takes, and adds it up. One
 * that does not answer keeps nothing from the others.
 */
export async function sampleUsage(
  context: Context,
  computerIds: readonly string[],
  now: number,
): Promise<void> {
  const elapsed = Math.min(now - (context.sampledAt ?? now), LONGEST_MS);
  context.sampledAt = now;
  for (const computerId of computerIds) {
    try {
      await sample(context, computerId, { now, elapsed });
    } catch (error) {
      context.logger?.warn(
        { err: error, computerId },
        "Computer usage not recorded",
      );
      await recheck(context, computerId).catch((failure: unknown) =>
        context.logger?.warn(
          { err: failure, computerId },
          "Computer state not read",
        ),
      );
    }
  }
}

/** The last four weeks of the agents named, day by day. */
export function usageOf(
  db: Database,
  workspaceId: string,
  agentIds: readonly string[],
  now = Date.now(),
): ComputerUsage {
  const timezone = timezoneOf(db, workspaceId);
  // Counted back from today's date: a clock change never skips a day.
  const today = Date.parse(dayIn(timezone, now));
  const days = Array.from({ length: KEPT_DAYS }, (_, index) =>
    new Date(today - (KEPT_DAYS - 1 - index) * DAY_MS)
      .toISOString()
      .slice(0, 10),
  );
  const rows = db
    .select({ agentId: member.agentId, usage: computerUsage })
    .from(computerUsage)
    .innerJoin(member, eq(member.id, computerUsage.memberId))
    .where(
      and(
        eq(member.workspaceId, workspaceId),
        inArray(member.agentId, [...agentIds]),
        gte(computerUsage.day, days[0] ?? ""),
      ),
    )
    .all();
  const entries = rows.flatMap(({ agentId, usage }) => {
    if (agentId === null) return [];
    const { day, activeMs, browserMs, awakeMs, cpuMs } = usage;
    const average =
      awakeMs === 0 ? 0 : usage.memoryMbSeconds / (awakeMs / 1000);
    const memoryBytes = Math.round(average * MIB);
    return [{ agentId, day, activeMs, browserMs, awakeMs, cpuMs, memoryBytes }];
  });
  return { days, entries };
}
