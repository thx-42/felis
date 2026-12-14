/**
 * Who uses which computer of a workspace, and who waits for one.
 *
 * An agent holds a place in at most one computer, among those it may use; a
 * computer has one place or several (D-242). When they are all taken, it waits
 * in the workspace's line; a place that frees up goes to the first in line who
 * may use it. An agent gets back the computer it used last when that one
 * is free, so its files are where it left them.
 */

type Waiter = {
  agentMemberId: string;
  /** The computers it may take; any of them when absent. */
  allowed: readonly string[] | undefined;
  grant(computerId: string): void;
  fail(reason: Error): void;
};

type Workspace = {
  /** computerId → agents holding a place in it. */
  holders: Map<string, Set<string>>;
  line: Waiter[];
};

export type LeasesDeps = {
  /** The workspace's computers, oldest first. */
  computersOf(workspaceId: string): string[];
  /** How many agents it takes at once; one when absent. */
  placesOf?(computerId: string): number;
  /** The computer an agent used last, before this process started. */
  lastUsed?(agentMemberId: string): string | undefined;
  /** Someone took, freed or started waiting for a computer. */
  onChange(workspaceId: string): void;
};

type State = {
  deps: LeasesDeps;
  workspaces: Map<string, Workspace>;
  /** agent → workspace and computer held. */
  held: Map<string, { workspaceId: string; computerId: string }>;
  /** agent → the computer it used last. */
  last: Map<string, string>;
  /** agent → its wait in progress. */
  pending: Map<string, Promise<string>>;
};

function workspaceOf(state: State, workspaceId: string): Workspace {
  let found = state.workspaces.get(workspaceId);
  if (!found) {
    found = { holders: new Map(), line: [] };
    state.workspaces.set(workspaceId, found);
  }
  return found;
}

function holdersOf(entry: Workspace, computerId: string): string[] {
  return [...(entry.holders.get(computerId) ?? [])];
}

/** A computer with a place left: the one it knows, else one already in use. */
function free(
  state: State,
  workspaceId: string,
  allowed: readonly string[] | undefined,
  preferred: string | undefined,
): string | undefined {
  const entry = workspaceOf(state, workspaceId);
  const taken = (id: string) => holdersOf(entry, id).length;
  const all = state.deps
    .computersOf(workspaceId)
    .filter(
      (id) =>
        taken(id) < (state.deps.placesOf?.(id) ?? 1) &&
        (allowed?.includes(id) ?? true),
    );
  if (preferred !== undefined && all.includes(preferred)) return preferred;
  return all.find((id) => taken(id) > 0) ?? all[0];
}

function give(
  state: State,
  workspaceId: string,
  computerId: string,
  agent: string,
): void {
  const { holders } = workspaceOf(state, workspaceId);
  holders.set(computerId, (holders.get(computerId) ?? new Set()).add(agent));
  state.held.set(agent, { workspaceId, computerId });
  state.last.set(agent, computerId);
}

/** Hands free computers to those waiting who may use them, in order. */
function serve(state: State, workspaceId: string): void {
  const { line } = workspaceOf(state, workspaceId);
  for (const waiter of [...line]) {
    const computerId = free(
      state,
      workspaceId,
      waiter.allowed,
      state.last.get(waiter.agentMemberId) ??
        state.deps.lastUsed?.(waiter.agentMemberId),
    );
    if (computerId === undefined) continue;
    line.splice(line.indexOf(waiter), 1);
    give(state, workspaceId, computerId, waiter.agentMemberId);
    waiter.grant(computerId);
  }
}

function acquire(
  state: State,
  workspaceId: string,
  agentMemberId: string,
  allowed: readonly string[] | undefined,
): Promise<string> {
  const current = state.held.get(agentMemberId);
  if (current) return Promise.resolve(current.computerId);
  const waiting = state.pending.get(agentMemberId);
  if (waiting) return waiting;
  const { line } = workspaceOf(state, workspaceId);
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  line.push({ agentMemberId, allowed, grant: resolve, fail: reject });
  state.pending.set(agentMemberId, promise);
  const done = () => state.pending.delete(agentMemberId);
  promise.then(done, done);
  serve(state, workspaceId);
  state.deps.onChange(workspaceId);
  return promise;
}

/** Takes the agent out of the line: its wait fails with `reason`. */
function leave(state: State, agentMemberId: string, reason: Error): void {
  for (const [workspaceId, entry] of state.workspaces) {
    const index = entry.line.findIndex(
      (waiter) => waiter.agentMemberId === agentMemberId,
    );
    if (index === -1) continue;
    const [waiter] = entry.line.splice(index, 1);
    waiter?.fail(reason);
    state.deps.onChange(workspaceId);
  }
}

function release(state: State, agentMemberId: string): void {
  const current = state.held.get(agentMemberId);
  if (!current) return;
  state.held.delete(agentMemberId);
  workspaceOf(state, current.workspaceId)
    .holders.get(current.computerId)
    ?.delete(agentMemberId);
  serve(state, current.workspaceId);
  state.deps.onChange(current.workspaceId);
}

/**
 * What the agent may use changed: it gives back a computer it lost, and its
 * wait follows the new list, or fails when nothing is left.
 */
function restrict(
  state: State,
  agentMemberId: string,
  allowed: readonly string[],
  reason: Error,
): void {
  const current = state.held.get(agentMemberId);
  if (current && !allowed.includes(current.computerId)) {
    release(state, agentMemberId);
  }
  if (allowed.length === 0) leave(state, agentMemberId, reason);
  for (const [workspaceId, entry] of state.workspaces) {
    const waiter = entry.line.find((w) => w.agentMemberId === agentMemberId);
    if (!waiter) continue;
    waiter.allowed = allowed;
    serve(state, workspaceId);
    state.deps.onChange(workspaceId);
  }
}

/** Computers were added, removed or given more room: forget the gone ones, serve the line. */
function refresh(state: State, workspaceId: string): void {
  const { holders } = workspaceOf(state, workspaceId);
  const known = new Set(state.deps.computersOf(workspaceId));
  for (const [computerId, agents] of holders) {
    if (known.has(computerId)) continue;
    holders.delete(computerId);
    for (const agent of agents) state.held.delete(agent);
  }
  serve(state, workspaceId);
  state.deps.onChange(workspaceId);
}

export function createLeases(deps: LeasesDeps) {
  const state: State = {
    deps,
    workspaces: new Map(),
    held: new Map(),
    last: new Map(),
    pending: new Map(),
  };
  return {
    /** The agent's computer: at once when one is free, else after its turn. */
    acquire: (
      workspaceId: string,
      agentMemberId: string,
      allowed?: readonly string[],
    ) => acquire(state, workspaceId, agentMemberId, allowed),
    restrict: (
      agentMemberId: string,
      allowed: readonly string[],
      reason: Error,
    ) => restrict(state, agentMemberId, allowed, reason),
    /** The agent is done for now: its computer goes to the next in line. */
    release: (agentMemberId: string) => release(state, agentMemberId),
    leave: (agentMemberId: string, reason: Error) =>
      leave(state, agentMemberId, reason),
    refresh: (workspaceId: string) => refresh(state, workspaceId),
    waiting: (agentMemberId: string) => state.pending.has(agentMemberId),
    holderOf: (workspaceId: string, computerId: string) =>
      holdersOf(workspaceOf(state, workspaceId), computerId)[0],
    holdersOf: (workspaceId: string, computerId: string) =>
      holdersOf(workspaceOf(state, workspaceId), computerId),
    heldBy: (agentMemberId: string) =>
      state.held.get(agentMemberId)?.computerId,
    lastOf: (agentMemberId: string) => state.last.get(agentMemberId),
    /** Agents waiting for a computer, first in line first. */
    lineOf: (workspaceId: string) =>
      workspaceOf(state, workspaceId).line.map((entry) => entry.agentMemberId),
    holders: () =>
      [...state.held.entries()].map(([agentMemberId, entry]) => ({
        agentMemberId,
        ...entry,
      })),
  };
}

export type Leases = ReturnType<typeof createLeases>;
