import type { ComputerState } from "@felis/shared";
import { and, eq, inArray, lt } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { computer, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { appendEvent } from "../runs/journal.ts";
import type { ComputerAccess } from "./access.ts";
import { createLeases, type Leases } from "./leases.ts";
import type { SpawnerLink } from "./link.ts";
import { takeAllowed } from "./rights.ts";
import {
  addComputer,
  computerIds,
  computerSeat,
  seatsOf,
  touchComputer,
} from "./rows.ts";
import { createViewers, type Viewers } from "./viewers.ts";

export type ComputerControl = "start" | "stop" | "reset";

type Deps = {
  db: Database;
  link: SpawnerLink;
  notify(workspaceId: string): void;
  logger?: Logger | undefined;
  /** Stops a computer unused for this long. */
  idleMs?: number;
  /** An agent done with its actions keeps its computer this long. */
  graceMs?: number;
};

type Pause = { done: Promise<void>; release(): void };

type Context = Deps & {
  states: Map<string, ComputerState>;
  /** Computers a human holds: the actions on them wait. */
  paused: Map<string, Pause>;
  /** The screens humans have open. */
  viewers: Viewers;
  leases: Leases;
  /** agent → its last ended turn. */
  ended: Map<string, symbol>;
  /** agent → actions in progress on its computer. */
  inFlight: Map<string, number>;
  /** agent → when it last acted on a computer. */
  lastAction: Map<string, number>;
};

function pause(): Pause {
  const { promise, resolve } = Promise.withResolvers<void>();
  return { done: promise, release: () => resolve() };
}

function changed(context: Context, workspaceId: string): void {
  appendEvent(context.db, workspaceId, "computer.updated", {});
  context.notify(workspaceId);
}

function setState(
  context: Context,
  computerId: string,
  state: ComputerState,
): void {
  if (context.states.get(computerId) === state) return;
  context.states.set(computerId, state);
  const row = context.db
    .select({ workspaceId: computer.workspaceId })
    .from(computer)
    .where(eq(computer.id, computerId))
    .get();
  if (row) changed(context, row.workspaceId);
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

/** Its computer for an action: taken in turn, started if needed. */
async function ready(context: Context, agentMemberId: string) {
  const { db, link, states, leases } = context;
  const { workspaceId, holder } = computerSeat(db, agentMemberId);
  // The first agent to need one gets the workspace's first computer.
  if (computerIds(db, workspaceId).length === 0) {
    addComputer(db, workspaceId);
  }
  const computerId = await takeAllowed(db, leases, {
    workspaceId,
    agentMemberId,
    holder,
    all: computerIds(db, workspaceId),
    assertStillWanted: turnGuard(context, holder),
  });
  context.lastAction.set(holder, Date.now());
  await context.paused.get(computerId)?.done;
  touchComputer(db, computerId);
  if (states.get(computerId) !== "running") {
    const started = await link.request({ type: "computer.start", computerId });
    setState(context, computerId, started.state);
  }
  return computerId;
}

/** Counts the action while it runs: its computer stays the agent's. */
async function acting<T>(
  context: Context,
  agentMemberId: string,
  action: (computerId: string) => Promise<T>,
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

/** The agent has a run going, in any workspace: what it holds stays its own. */
export function running(db: Database, agentMemberId: string): boolean {
  const found = db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        inArray(run.agentMemberId, seatsOf(db, agentMemberId)),
        eq(run.status, "running"),
      ),
    )
    .limit(1)
    .get();
  return found !== undefined;
}

/** Frees the agent's computer once it has no run going and no action left. */
function releaseIfIdle(context: Context, agentMemberId: string): void {
  if (running(context.db, agentMemberId)) return;
  if ((context.inFlight.get(agentMemberId) ?? 0) > 0) return;
  context.leases.release(agentMemberId);
}

async function control(
  context: Context,
  computerId: string,
  action: ComputerControl,
): Promise<void> {
  const { link } = context;
  const result =
    action === "start"
      ? await link.request({ type: "computer.start", computerId })
      : action === "stop"
        ? await link.request({ type: "computer.stop", computerId })
        : await link.request({
            type: "computer.remove",
            computerId,
            keepFiles: false,
          });
  setState(context, computerId, result.state);
}

/** Stops idle computers; frees those their agent no longer needs. */
async function sweep(context: Context, now: number): Promise<void> {
  const grace = context.graceMs ?? 10_000;
  for (const held of context.leases.holders()) {
    const last = context.lastAction.get(held.agentMemberId) ?? 0;
    if (now - last >= grace) releaseIfIdle(context, held.agentMemberId);
  }
  const since = new Date(now - (context.idleMs ?? 15 * 60_000));
  const idle = context.db
    .select()
    .from(computer)
    .where(lt(computer.lastUsedAt, since))
    .all()
    .filter(
      (row) =>
        context.states.get(row.id) === "running" &&
        !context.viewers.has(row.id) &&
        context.leases.holderOf(row.workspaceId, row.id) === undefined,
    );
  for (const row of idle) {
    try {
      await control(context, row.id, "stop");
    } catch (error) {
      context.logger?.warn(
        { err: error, computerId: row.id },
        "Stopping the computer failed",
      );
    }
  }
}

async function remove(
  context: Context,
  workspaceId: string,
  computerId: string,
): Promise<void> {
  if (context.leases.holderOf(workspaceId, computerId) !== undefined) {
    throw new AppError("COMPUTER_IN_USE", "computers:errors.inUse");
  }
  await control(context, computerId, "reset");
  context.db.delete(computer).where(eq(computer.id, computerId)).run();
  context.states.delete(computerId);
  context.leases.refresh(workspaceId);
}

function takeOver(context: Context, computerId: string, active: boolean) {
  const current = context.paused.get(computerId);
  if (active && !current) context.paused.set(computerId, pause());
  if (!active && current) {
    context.paused.delete(computerId);
    current.release();
  }
  const row = context.db
    .select({ workspaceId: computer.workspaceId })
    .from(computer)
    .where(eq(computer.id, computerId))
    .get();
  if (row) changed(context, row.workspaceId);
}

/** The workspace's computers: rows here, containers through the spawner. */
export function createComputers(deps: Deps) {
  const context: Context = {
    ...deps,
    states: new Map(),
    paused: new Map(),
    viewers: createViewers(deps.db, (computerId) =>
      takeOver(context, computerId, false),
    ),
    ended: new Map(),
    inFlight: new Map(),
    lastAction: new Map(),
    leases: createLeases({
      computersOf: (workspaceId) => computerIds(deps.db, workspaceId),
      onChange: (workspaceId) => changed(context, workspaceId),
    }),
  };
  const { link } = deps;
  const access: ComputerAccess = {
    exec: (agentId, input) =>
      acting(context, agentId, (computerId) =>
        link.request({ type: "exec", computerId, ...input }),
      ),
    readFile: (agentId, input) =>
      acting(context, agentId, (computerId) =>
        link.request({ type: "file.read", computerId, ...input }),
      ),
    writeFile: (agentId, input) =>
      acting(context, agentId, (computerId) =>
        link.request({ type: "file.write", computerId, ...input }),
      ),
  };
  return {
    access,
    leases: context.leases,
    control: (computerId: string, action: ComputerControl) =>
      control(context, computerId, action),
    /** Deletes a computer that nobody uses, files included. */
    remove: (workspaceId: string, computerId: string) =>
      remove(context, workspaceId, computerId),
    /** A computer was added: those waiting may take it. */
    added: (workspaceId: string) => context.leases.refresh(workspaceId),
    sweep: (now = Date.now()) => sweep(context, now),
    /** An agent's turn ended: its computer goes to the next in line. */
    turnEnded(agentMemberId: string): void {
      if (running(deps.db, agentMemberId)) return;
      const { holder } = computerSeat(deps.db, agentMemberId);
      context.ended.set(holder, Symbol());
      context.leases.leave(holder, waitEnded());
      releaseIfIdle(context, holder);
    },
    /** What the spawner reports when it (re)connects. */
    onStates(list: { computerId: string; state: ComputerState }[]): void {
      for (const entry of list)
        setState(context, entry.computerId, entry.state);
    },
    /** A human watches a computer's screen, until the returned call. */
    watch: (computerId: string) => context.viewers.watch(computerId),
    /** A human takes a computer over, or gives it back. */
    takeOver: (computerId: string, active: boolean) =>
      takeOver(context, computerId, active),
    takenOver: (computerId: string) => context.paused.has(computerId),
    /** The agent's computer, waiting its turn if needed (MCP processes). */
    computerOf: (agentMemberId: string) => ready(context, agentMemberId),
    stateOf: (computerId: string): ComputerState =>
      context.states.get(computerId) ?? "absent",
  };
}

export type Computers = ReturnType<typeof createComputers>;
