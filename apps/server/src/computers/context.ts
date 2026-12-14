import type { ComputerState, SeatUsage } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { agentSeat, computer } from "../db/schema.ts";
import { appendEvent } from "../runs/journal.ts";
import type { AgentSeat } from "./agent-seats.ts";
import type { Leases } from "./leases.ts";
import type { SpawnerLink } from "./link.ts";
import { awaitsHuman } from "./rows.ts";
import type { Viewers } from "./viewers.ts";

export type ComputersDeps = {
  db: Database;
  link: SpawnerLink;
  notify(workspaceId: string): void;
  logger?: Logger | undefined;
  /** An agent done with its actions keeps its place this long. */
  graceMs?: number;
};

/** Where the count of a seat's processor time starts from when it wakes up. */
export const NO_USAGE = { memoryBytes: 0, cpuMs: 0, browser: false };

export type Pause = { done: Promise<void>; release(): void };

export type ComputerRow = typeof computer.$inferSelect;

/** What the parts of the computers service share. */
export type Context = ComputersDeps & {
  states: Map<string, ComputerState>;
  /** Computers this process started or found started, with today's image. */
  checked: Set<string>;
  /** computer → the last of its power changes, done one after the other. */
  power: Map<string, Promise<unknown>>;
  /** Seats (by id) a human holds: the actions on them wait. */
  paused: Map<string, Pause>;
  /** The screens humans have open, by seat id. */
  viewers: Viewers;
  leases: Leases;
  /** agent → its last ended turn. */
  ended: Map<string, symbol>;
  /** agent → actions in progress on its computer. */
  inFlight: Map<string, number>;
  /** agent → when it last acted on a computer. */
  lastAction: Map<string, number>;
  /** seat id → what it took at the last sample. */
  samples: Map<string, Omit<SeatUsage, "seat">>;
  sampledAt: number | undefined;
};

export function changed(context: Context, workspaceId: string): void {
  appendEvent(context.db, workspaceId, "computer.updated", {});
  context.notify(workspaceId);
}

export function computerRow(
  db: Database,
  computerId: string,
): ComputerRow | undefined {
  return db.select().from(computer).where(eq(computer.id, computerId)).get();
}

export function computerChanged(context: Context, computerId: string): void {
  const row = computerRow(context.db, computerId);
  if (row) changed(context, row.workspaceId);
}

export function setState(
  context: Context,
  computerId: string,
  state: ComputerState,
): void {
  if (context.states.get(computerId) === state) return;
  context.states.set(computerId, state);
  computerChanged(context, computerId);
}

/** Runs a power change once the previous ones of that computer are done. */
export function inTurn<T>(
  context: Context,
  computerId: string,
  change: () => Promise<T>,
): Promise<T> {
  const previous = context.power.get(computerId) ?? Promise.resolve();
  const next = previous.then(change, change);
  context.power.set(computerId, next);
  const forget = () => {
    if (context.power.get(computerId) === next) {
      context.power.delete(computerId);
    }
  };
  next.then(forget, forget);
  return next;
}

/** What an agent has open waits this long for the human it asked. */
const ANSWER_MS = 60 * 60_000;

/**
 * An agent works there, a human watches its screen, or is about to: the page
 * an agent asks them to sign in on must still be open when they come.
 */
export function inUse(context: Context, { id }: AgentSeat): boolean {
  const { db, leases, viewers } = context;
  if (viewers.has(id)) return true;
  const seat = db.select().from(agentSeat).where(eq(agentSeat.id, id)).get();
  if (!seat?.memberId) return false;
  return (
    leases.heldBy(seat.memberId) === seat.computerId ||
    (Date.now() - seat.lastUsedAt.getTime() < ANSWER_MS &&
      awaitsHuman(db, seat.memberId))
  );
}
