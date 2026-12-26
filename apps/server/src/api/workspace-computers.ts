import {
  type ComputerConfig,
  type ComputerList,
  computerConfigSchema,
} from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { agentInComputer } from "../computers/agent-view.ts";
import { borrowersOf } from "../computers/borrowed.ts";
import { addComputer } from "../computers/rows.ts";
import type { Computers } from "../computers/service.ts";
import { agentRights, setComputerRight } from "../computers/set-rights.ts";
import { usageOf } from "../computers/usage.ts";
import type { Database } from "../db/database.ts";
import { agent, computer } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireRight } from "../roles/role-guard.ts";
import type { createVault } from "../vault/vault.ts";
import { requireComputers } from "./computer.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

export function workspaceComputerIds(
  db: Database,
  workspaceId: string,
): string[] {
  return workspaceComputers(db, workspaceId).map((row) => row.id);
}

export function workspaceComputers(db: Database, workspaceId: string) {
  return db
    .select()
    .from(computer)
    .where(eq(computer.workspaceId, workspaceId))
    .orderBy(asc(computer.createdAt), asc(computer.id))
    .all();
}

/** The workspace's agents a human may know of: a personal one is its owner's. */
function knownAgents(db: Database, userId: string, workspaceId: string) {
  return new Set(
    db
      .select({ id: agent.id, owner: agent.ownerUserId })
      .from(agent)
      .where(and(eq(agent.workspaceId, workspaceId), isNull(agent.retiredAt)))
      .all()
      .filter((row) => row.owner === null || row.owner === userId)
      .map((row) => row.id),
  );
}

export async function listComputers(
  db: Database,
  computers: Computers | undefined,
  input: { userId: string; workspaceId: string },
): Promise<ComputerList> {
  if (!computers) return { available: false, computers: [] };
  const { userId, workspaceId } = input;
  const rows = workspaceComputers(db, workspaceId);
  const known = knownAgents(db, userId, workspaceId);
  const rights = (
    await agentRights(
      db,
      workspaceId,
      rows.map((row) => row.id),
    )
  ).filter((right) => known.has(right.agentId));
  // Their own representative at work here: no one else sees it (D-430).
  const all = rows.map((row) => row.id);
  for (const one of borrowersOf(db, userId)) {
    if (one.workspaceId === workspaceId) rights.push({ ...one, allowed: all });
  }
  return {
    available: true,
    computers: rows.map((row, index) => ({
      id: row.id,
      name: row.name,
      number: index + 1,
      state: computers.stateOf(row.id),
      asleepSince: row.asleepAt?.getTime() ?? null,
      memoryMb: row.memoryMb,
      sleepAfterMinutes: row.sleepAfterMinutes,
      localNetwork: row.localNetwork,
      agents: rights
        .filter((right) => right.allowed.includes(row.id))
        .map((right) => agentInComputer(db, computers, row.id, right)),
    })),
  };
}

/** The computer, if it belongs to a workspace the user is in. */
export function computerFor(db: Database, userId: string, computerId: string) {
  const row = db
    .select()
    .from(computer)
    .where(eq(computer.id, computerId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "computers:errors.notFound");
  requireMember(db, userId, row.workspaceId);
  return row;
}

type Deps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  computers: Computers | undefined;
};

/** Gives the computer to the agents ticked, takes it back from the others. */
async function allowOnly(
  deps: Deps,
  input: { userId: string; workspaceId: string; computerId: string },
  agentIds: readonly string[],
): Promise<void> {
  const { userId, workspaceId, computerId } = input;
  const all = workspaceComputerIds(deps.db, workspaceId);
  const known = knownAgents(deps.db, userId, workspaceId);
  for (const right of await agentRights(deps.db, workspaceId, all)) {
    const { agentId } = right;
    const allowed = agentIds.includes(agentId);
    // Someone else's personal agent was not on the list: it stays as it is.
    if (!known.has(agentId)) continue;
    if (allowed === right.allowed.includes(computerId)) continue;
    await setComputerRight(deps, {
      workspaceId,
      computerId,
      agentId,
      allowed,
      all,
    });
  }
}

async function configure(
  deps: Deps & { computers: Computers },
  input: { userId: string; workspaceId: string; computerId: string },
  { name, memoryMb, sleepAfterMinutes, localNetwork, agentIds }: ComputerConfig,
): Promise<void> {
  // Refused while an agent works there, and then nothing has changed.
  await deps.computers.setLocalNetwork(input.computerId, localNetwork);
  // The spawner may refuse a size: the rest is not saved then.
  await deps.computers.resize(input.computerId, memoryMb);
  deps.db
    .update(computer)
    .set({ name, sleepAfterMinutes })
    .where(eq(computer.id, input.computerId))
    .run();
  await allowOnly(deps, input, agentIds);
}

/** The workspace's computers, where its agents work side by side. */
export function workspaceComputerRoutes(
  db: Database,
  vault: ReturnType<typeof createVault>,
  computers: Computers | undefined,
) {
  const deps = { db, vault, computers };
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/computers", async (context) => {
      const { userId } = context.var;
      const workspaceId = context.req.param("ws");
      requireMember(db, userId, workspaceId);
      return context.json(
        await listComputers(db, computers, { userId, workspaceId }),
      );
    })
    .get("/workspaces/:ws/computer-usage", (context) => {
      const { userId } = context.var;
      const workspaceId = context.req.param("ws");
      requireMember(db, userId, workspaceId);
      const known = knownAgents(db, userId, workspaceId);
      return context.json(usageOf(db, workspaceId, [...known]));
    })
    .post(
      "/workspaces/:ws/computers",
      jsonBody(computerConfigSchema),
      async (context) => {
        const { userId } = context.var;
        const workspaceId = context.req.param("ws");
        requireRight(db, userId, workspaceId, "workspace");
        const service = requireComputers(computers);
        const { agentIds, ...settings } = context.req.valid("json");
        const computerId = addComputer(db, workspaceId, settings);
        await allowOnly(deps, { userId, workspaceId, computerId }, agentIds);
        service.added(workspaceId);
        return context.json(
          await listComputers(db, computers, { userId, workspaceId }),
          201,
        );
      },
    )
    .put("/computers/:id", jsonBody(computerConfigSchema), async (context) => {
      const { userId } = context.var;
      const row = computerFor(db, userId, context.req.param("id"));
      const { workspaceId } = row;
      requireRight(db, userId, workspaceId, "workspace");
      await configure(
        { ...deps, computers: requireComputers(computers) },
        { userId, workspaceId, computerId: row.id },
        context.req.valid("json"),
      );
      return context.json(
        await listComputers(db, computers, { userId, workspaceId }),
      );
    })
    .delete("/computers/:id", async (context) => {
      const { userId } = context.var;
      const row = computerFor(db, userId, context.req.param("id"));
      const { workspaceId } = row;
      requireRight(db, userId, workspaceId, "workspace");
      await requireComputers(computers).remove(workspaceId, row.id);
      return context.json(
        await listComputers(db, computers, { userId, workspaceId }),
      );
    })
    .post("/computers/:id/sleep", async (context) => {
      const { userId } = context.var;
      const row = computerFor(db, userId, context.req.param("id"));
      const { workspaceId } = row;
      await requireComputers(computers).sleep(row.id);
      return context.json(
        await listComputers(db, computers, { userId, workspaceId }),
      );
    });
}
