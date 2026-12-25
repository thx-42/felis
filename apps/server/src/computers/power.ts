import { computerPlaces } from "@felis/shared";
import { eq } from "drizzle-orm";
import { computer } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type AgentSeat, seatsIn, updateSeat } from "./agent-seats.ts";
import {
  type ComputerRow,
  type Context,
  changed,
  computerRow,
  inTurn,
  inUse,
  NO_USAGE,
  setState,
} from "./context.ts";

const MIB = 1024 * 1024;

function existing(context: Context, computerId: string): ComputerRow {
  const row = computerRow(context.db, computerId);
  if (!row) throw new AppError("NOT_FOUND", "computers:errors.notFound");
  return row;
}

/** Starts it if needed; the first time, the spawner also checks its image. */
async function started(context: Context, row: ComputerRow): Promise<void> {
  const { states, checked, link, db } = context;
  if (states.get(row.id) === "running" && checked.has(row.id)) return;
  const { state } = await link.request({
    type: "computer.start",
    computerId: row.id,
    memoryBytes: row.memoryMb * MIB,
    localNetwork: row.localNetwork,
  });
  checked.add(row.id);
  db.update(computer)
    .set({ asleepAt: null })
    .where(eq(computer.id, row.id))
    .run();
  setState(context, row.id, state);
}

/** Puts seats to sleep: all that runs there ends, their files stay. */
async function sleepSeats(
  context: Context,
  row: ComputerRow,
  seats: AgentSeat[],
): Promise<void> {
  if (seats.length === 0) return;
  if (context.states.get(row.id) === "running") {
    await context.link.request({
      type: "computer.sleep",
      computerId: row.id,
      seats: seats.map((seat) => seat.number),
    });
  }
  const now = new Date();
  for (const seat of seats) {
    updateSeat(context.db, seat.id, { asleepAt: now });
    context.samples.set(seat.id, NO_USAGE);
  }
  changed(context, row.workspaceId);
}

const awake = (seat: AgentSeat) => seat.asleepAt === null;

/**
 * Agents done working keep their browser open for a while: the ones unused for
 * longest fall asleep when their memory is needed.
 */
async function makeRoom(
  context: Context,
  row: ComputerRow,
  arriving: AgentSeat,
): Promise<void> {
  const others = seatsIn(context.db, row.id).filter(
    (seat) => awake(seat) && seat.id !== arriving.id,
  );
  const excess = others.length + 1 - computerPlaces(row.memoryMb);
  if (excess <= 0) return;
  const idle = others.filter((seat) => !inUse(context, seat));
  await sleepSeats(context, row, idle.slice(0, excess));
}

/**
 * The seat awake in its running computer. `assertHeld` throws when the agent
 * lost its place while it waited for its turn.
 */
export function wakeSeat(
  context: Context,
  seat: AgentSeat,
  assertHeld: () => void = () => undefined,
): Promise<void> {
  return inTurn(context, seat.computerId, async () => {
    assertHeld();
    const row = existing(context, seat.computerId);
    await started(context, row);
    assertHeld();
    const now = new Date();
    const known = seatsIn(context.db, row.id).find(({ id }) => id === seat.id);
    if (known && !awake(known)) {
      await makeRoom(context, row, seat);
      context.samples.set(seat.id, NO_USAGE);
      updateSeat(context.db, seat.id, { asleepAt: null, lastUsedAt: now });
      changed(context, row.workspaceId);
    } else {
      updateSeat(context.db, seat.id, { lastUsedAt: now });
    }
  });
}

export function sleepSeat(context: Context, seat: AgentSeat): Promise<void> {
  return inTurn(context, seat.computerId, () =>
    sleepSeats(context, existing(context, seat.computerId), [seat]),
  );
}

async function stop(context: Context, row: ComputerRow): Promise<void> {
  const { state } = await context.link.request({
    type: "computer.stop",
    computerId: row.id,
  });
  const now = new Date();
  for (const seat of seatsIn(context.db, row.id).filter(awake)) {
    updateSeat(context.db, seat.id, { asleepAt: now });
    context.samples.set(seat.id, NO_USAGE);
  }
  context.db
    .update(computer)
    .set({ asleepAt: now })
    .where(eq(computer.id, row.id))
    .run();
  setState(context, row.id, state);
}

/** A human puts the whole computer to sleep, whoever works there. */
export function sleepComputer(
  context: Context,
  computerId: string,
): Promise<void> {
  return inTurn(context, computerId, () =>
    stop(context, existing(context, computerId)),
  );
}

/** Its agents unused for long enough fall asleep; it does once they all are. */
export function sleepIfIdle(
  context: Context,
  computerId: string,
  now: number,
): Promise<void> {
  return inTurn(context, computerId, async () => {
    const row = existing(context, computerId);
    const nap = row.sleepAfterMinutes;
    const idle = seatsIn(context.db, row.id).filter(
      (seat) =>
        awake(seat) &&
        !inUse(context, seat) &&
        (seat.memberId === null ||
          (nap !== null && now - seat.lastUsedAt.getTime() >= nap * 60_000)),
    );
    await sleepSeats(context, row, idle);
    const left = seatsIn(context.db, row.id).filter(
      (seat) => awake(seat) || inUse(context, seat),
    );
    if (left.length === 0) await stop(context, row);
  });
}

/** Gives a computer another size; at once when it runs. */
export function resize(
  context: Context,
  computerId: string,
  memoryMb: number,
): Promise<void> {
  return inTurn(context, computerId, async () => {
    const row = existing(context, computerId);
    if (row.memoryMb === memoryMb) return;
    if (context.states.get(computerId) === "running") {
      await context.link.request({
        type: "computer.start",
        computerId,
        memoryBytes: memoryMb * MIB,
        localNetwork: row.localNetwork,
      });
    }
    context.db
      .update(computer)
      .set({ memoryMb })
      .where(eq(computer.id, computerId))
      .run();
  });
}

/**
 * Opens or cuts a computer's local network. Docker only changes it on a new
 * container: the computer goes to sleep, and wakes on the other network.
 */
export function setLocalNetwork(
  context: Context,
  computerId: string,
  localNetwork: boolean,
): Promise<void> {
  return inTurn(context, computerId, async () => {
    const row = existing(context, computerId);
    if (row.localNetwork === localNetwork) return;
    const { workspaceId } = row;
    if (context.leases.holdersOf(workspaceId, computerId).length > 0) {
      throw new AppError("COMPUTER_IN_USE", "computers:errors.inUse");
    }
    if (context.states.get(computerId) === "running") await stop(context, row);
    context.db
      .update(computer)
      .set({ localNetwork })
      .where(eq(computer.id, computerId))
      .run();
    changed(context, workspaceId);
  });
}

/** Deletes a computer that nobody uses, files included. */
export function removeComputer(
  context: Context,
  workspaceId: string,
  computerId: string,
): Promise<void> {
  return inTurn(context, computerId, async () => {
    if (context.leases.holdersOf(workspaceId, computerId).length > 0) {
      throw new AppError("COMPUTER_IN_USE", "computers:errors.inUse");
    }
    await context.link.request({
      type: "computer.remove",
      computerId,
      keepFiles: false,
    });
    context.db.delete(computer).where(eq(computer.id, computerId)).run();
    context.states.delete(computerId);
    context.checked.delete(computerId);
    context.leases.refresh(workspaceId);
  });
}
