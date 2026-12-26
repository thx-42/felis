import { type ComputerState, computerPlaces } from "@felis/shared";
import { AppError } from "../errors.ts";
import type { ComputerAccess } from "./access.ts";
import {
  type AgentSeat,
  findSeat,
  lastSeat,
  seatById,
  seatRef,
  seatsIn,
  takeSeat,
  updateSeat,
} from "./agent-seats.ts";
import {
  type ComputersDeps,
  type Context,
  changed,
  computerChanged,
  computerRow,
  inUse,
  type Pause,
} from "./context.ts";
import { createLeases } from "./leases.ts";
import {
  removeComputer,
  resize,
  setLocalNetwork,
  sleepComputer,
  sleepSeat,
  wakeSeat,
} from "./power.ts";
import { noneAllowed, takeAllowed } from "./rights.ts";
import { addComputer, computerIds, computerSeat, running } from "./rows.ts";
import { onStates } from "./states.ts";
import { releaseIfIdle, sweep } from "./sweep.ts";
import { createViewers } from "./viewers.ts";

function pause(): Pause {
  const { promise, resolve } = Promise.withResolvers<void>();
  return { done: promise, release: () => resolve() };
}

const waitEnded = () =>
  new AppError("COMPUTER_WAIT_ENDED", "computers:errors.waitEnded");

/** Throws once the agent's turn ended after this call. */
function turnGuard(context: Context, agentMemberId: string): () => void {
  const turn = context.ended.get(agentMemberId);
  return () => {
    if (context.ended.get(agentMemberId) !== turn) throw waitEnded();
  };
}

/** Its seat for an action: a place taken in turn, awake. */
async function ready(
  context: Context,
  agentMemberId: string,
): Promise<AgentSeat> {
  const { db, leases } = context;
  const { workspaceId, holder } = computerSeat(db, agentMemberId);
  // The first agent to need one gets the workspace's first computer.
  if (computerIds(db, workspaceId).length === 0) {
    addComputer(db, workspaceId);
  }
  const assertStillWanted = turnGuard(context, holder);
  const computerId = await takeAllowed(db, leases, {
    workspaceId,
    agentMemberId,
    holder,
    all: computerIds(db, workspaceId),
    assertStillWanted,
  });
  context.lastAction.set(holder, Date.now());
  const seat = takeSeat(db, computerId, holder);
  await context.paused.get(seat.id)?.done;
  // A human may have taken the computer away from it during the pause.
  await wakeSeat(context, seat, () => {
    if (leases.heldBy(holder) === computerId) return;
    assertStillWanted();
    throw noneAllowed();
  });
  return seat;
}

/** Counts the action while it runs: its place stays the agent's. */
async function acting<T>(
  context: Context,
  agentMemberId: string,
  action: (seat: AgentSeat) => Promise<T>,
): Promise<T> {
  const { inFlight } = context;
  const { holder } = computerSeat(context.db, agentMemberId);
  inFlight.set(holder, (inFlight.get(holder) ?? 0) + 1);
  try {
    return await action(await ready(context, agentMemberId));
  } finally {
    inFlight.set(holder, (inFlight.get(holder) ?? 1) - 1);
    context.lastAction.set(holder, Date.now());
  }
}

function takeOver(context: Context, seat: AgentSeat, active: boolean): void {
  const current = context.paused.get(seat.id);
  if (active === (current !== undefined)) return;
  if (active) {
    context.paused.set(seat.id, pause());
  } else {
    context.paused.delete(seat.id);
    current?.release();
  }
  computerChanged(context, seat.computerId);
}

/** A human wakes an agent, if a place is left for it. */
async function wake(
  context: Context,
  computerId: string,
  memberId: string,
): Promise<void> {
  const row = computerRow(context.db, computerId);
  if (!row) throw new AppError("NOT_FOUND", "computers:errors.notFound");
  const busy = seatsIn(context.db, computerId).filter(
    (seat) => seat.memberId !== memberId && inUse(context, seat),
  );
  const there = findSeat(context.db, computerId, memberId)?.asleepAt === null;
  if (!there && busy.length >= computerPlaces(row.memoryMb)) {
    throw new AppError("COMPUTER_FULL", "computers:errors.full");
  }
  await wakeSeat(context, takeSeat(context.db, computerId, memberId));
}

/** An agent lost the right to some computers: nothing of it runs there. */
function restrict(
  context: Context,
  memberId: string,
  allowed: readonly string[],
): void {
  context.leases.restrict(memberId, allowed, noneAllowed());
  const { workspaceId } = computerSeat(context.db, memberId);
  for (const computerId of computerIds(context.db, workspaceId)) {
    const seat = findSeat(context.db, computerId, memberId);
    if (!seat || seat.asleepAt !== null || allowed.includes(computerId)) {
      continue;
    }
    sleepSeat(context, seat).catch((error: unknown) =>
      context.logger?.warn(
        { err: error, computerId },
        "Agent not put to sleep",
      ),
    );
  }
}

function createContext(deps: ComputersDeps): Context {
  const { db } = deps;
  const touch = (id: string) => updateSeat(db, id, { lastUsedAt: new Date() });
  const context: Context = {
    ...deps,
    states: new Map(),
    checked: new Set(),
    power: new Map(),
    paused: new Map(),
    viewers: createViewers({
      onOpen: touch,
      onClose: touch,
      // Whoever still sees « you have control » is told it is over.
      onLastClosed: (seatId) => {
        const seat = seatById(db, seatId);
        if (seat) takeOver(context, seat, false);
      },
    }),
    ended: new Map(),
    inFlight: new Map(),
    lastAction: new Map(),
    samples: new Map(),
    sampledAt: undefined,
    leases: createLeases({
      computersOf: (workspaceId) => computerIds(db, workspaceId),
      placesOf: (computerId) =>
        computerPlaces(computerRow(db, computerId)?.memoryMb ?? 0),
      lastUsed: (memberId) => lastSeat(db, memberId)?.computerId,
      onChange: (workspaceId) => changed(context, workspaceId),
    }),
  };
  return context;
}

function accessOf(context: Context): ComputerAccess {
  const { link } = context;
  const at = (seat: AgentSeat) => ({
    computerId: seat.computerId,
    seat: seatRef(seat),
  });
  return {
    exec: (agentId, input) =>
      acting(context, agentId, (seat) =>
        link.request({ type: "exec", ...at(seat), ...input }),
      ),
    readFile: (agentId, input) =>
      acting(context, agentId, (seat) =>
        link.request({ type: "file.read", ...at(seat), ...input }),
      ),
    writeFile: (agentId, input) =>
      acting(context, agentId, (seat) =>
        link.request({ type: "file.write", ...at(seat), ...input }),
      ),
  };
}

/** The workspace's computers: rows here, containers through the spawner. */
export function createComputers(deps: ComputersDeps) {
  const context = createContext(deps);
  const { db, leases } = context;
  return {
    access: accessOf(context),
    leases,
    /** Wakes an agent in a computer, for the human who wants to see it. */
    wake: (computerId: string, memberId: string) =>
      wake(context, computerId, memberId),
    sleepSeat: (seat: AgentSeat) => sleepSeat(context, seat),
    sleep: (computerId: string) => sleepComputer(context, computerId),
    async resize(computerId: string, memoryMb: number): Promise<void> {
      await resize(context, computerId, memoryMb);
      const row = computerRow(db, computerId);
      if (row) leases.refresh(row.workspaceId);
    },
    setLocalNetwork: (computerId: string, localNetwork: boolean) =>
      setLocalNetwork(context, computerId, localNetwork),
    remove: (workspaceId: string, computerId: string) =>
      removeComputer(context, workspaceId, computerId),
    restrict: (memberId: string, allowed: readonly string[]) =>
      restrict(context, memberId, allowed),
    /** A computer was added: those waiting may take it. */
    added: (workspaceId: string) => leases.refresh(workspaceId),
    sweep: (now = Date.now()) => sweep(context, now),
    /** An agent's turn ended: its place goes to the next in line. */
    turnEnded(agentMemberId: string): void {
      const { holder } = computerSeat(db, agentMemberId);
      // Its owner may have changed, meanwhile, whose computer it works on.
      for (const one of new Set([holder, agentMemberId])) {
        if (running(db, one)) continue;
        context.ended.set(one, Symbol());
        leases.leave(one, waitEnded());
        releaseIfIdle(context, one);
      }
    },
    onStates: (list: { computerId: string; state: ComputerState }[]) =>
      onStates(context, list),
    /** A human watches an agent's screen, until the returned call. */
    watch: (seatId: string) => context.viewers.watch(seatId),
    /** A human takes an agent's screen over, or gives it back. */
    takeOver: (seat: AgentSeat, active: boolean) =>
      takeOver(context, seat, active),
    takenOver: (seatId: string) => context.paused.has(seatId),
    /** Its browser was open at the last sample. */
    browsing: (seatId: string) => context.samples.get(seatId)?.browser ?? false,
    /** The agent's seat, waiting its turn if needed (MCP processes). */
    async mcpSeat(agentMemberId: string) {
      const seat = await ready(context, agentMemberId);
      return {
        computerId: seat.computerId,
        seat: seatRef(seat),
        inUse: () => inUse(context, seat),
      };
    },
    stateOf: (computerId: string): ComputerState =>
      context.states.get(computerId) ?? "absent",
  };
}

export type Computers = ReturnType<typeof createComputers>;
