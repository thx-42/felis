import {
  type AgentDelegate,
  type ComputerStatus,
  computerSettingsSchema,
  delegateSettingsSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { readAgentFile } from "../agents/agent-store.ts";
import { changeAgentFile } from "../agents/change-agent-file.ts";
import { loadAgentForUser } from "../agents/create-agent.ts";
import { ownerOfAgent } from "../agents/personal-guard.ts";
import { lastSeat } from "../computers/agent-seats.ts";
import { agentInComputer } from "../computers/agent-view.ts";
import { borrowersOf } from "../computers/borrowed.ts";
import { allowedComputers } from "../computers/rights.ts";
import { addComputer, awaitsHuman } from "../computers/rows.ts";
import type { Computers } from "../computers/service.ts";
import { writeComputers } from "../computers/set-rights.ts";
import type { Database } from "../db/database.ts";
import { member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { assertMayChangeAgent } from "../roles/role-guard.ts";
import { providerTargets } from "../runs/call-view.ts";
import type { createVault } from "../vault/vault.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";
import {
  workspaceComputerIds,
  workspaceComputers,
} from "./workspace-computers.ts";

export function agentOf(db: Database, userId: string, agentId: string) {
  const row = loadAgentForUser(db, userId, agentId);
  const self = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, row.id), eq(member.workspaceId, row.workspaceId)),
    )
    .get();
  if (!self) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  return { ...row, memberId: self.id };
}

/** The same agent, for a human who changes it (D-244). */
export function agentToChange(db: Database, userId: string, agentId: string) {
  const found = agentOf(db, userId, agentId);
  assertMayChangeAgent(db, userId, agentId);
  return found;
}

type Vault = ReturnType<typeof createVault>;

/** The computer an agent uses, else the one it used last, else its first. */
export function agentComputer(
  computers: Computers,
  agent: { memberId: string },
  /** The computers it may use: never another one. */
  known: readonly string[],
): string | null {
  const { leases } = computers;
  const wanted = leases.heldBy(agent.memberId) ?? leases.lastOf(agent.memberId);
  if (wanted !== undefined && known.includes(wanted)) return wanted;
  return known[0] ?? null;
}

/** The computers the agent's file allows it. */
export async function agentAllowed(
  db: Database,
  agent: { filePath: string; workspaceId: string },
): Promise<string[]> {
  const { header } = await readAgentFile(agent.filePath);
  return allowedComputers(header, workspaceComputerIds(db, agent.workspaceId));
}

/** The workspace's computer its owner's agent is at now, away from home. */
function borrowedNow(
  db: Database,
  computers: Computers,
  agent: { id: string },
) {
  const owner = ownerOfAgent(db, agent.id);
  if (owner === null) return undefined;
  for (const one of borrowersOf(db, owner)) {
    if (one.agentId !== agent.id) continue;
    const { memberId, workspaceId } = one;
    const held = computers.leases.heldBy(memberId);
    // It may have let its place go while it waits for its human.
    const computerId =
      held ??
      (awaitsHuman(db, memberId)
        ? lastSeat(db, memberId)?.computerId
        : undefined);
    if (computerId) return { computerId, memberId, workspaceId };
  }
  return undefined;
}

async function status(
  db: Database,
  computers: Computers | undefined,
  agent: ReturnType<typeof agentOf>,
): Promise<ComputerStatus> {
  const { header } = await readAgentFile(agent.filePath);
  const rows = workspaceComputers(db, agent.workspaceId);
  const allowed = allowedComputers(
    header,
    rows.map((row) => row.id),
  );
  const away = computers && borrowedNow(db, computers, agent);
  const computerId =
    away?.computerId ??
    (computers ? agentComputer(computers, agent, allowed) : null);
  return {
    available: computers !== undefined,
    enabled: header.computer === true,
    access: header.access ?? "full",
    computerId,
    workspaceId: away?.workspaceId ?? agent.workspaceId,
    computers: rows.map((row, index) => ({
      id: row.id,
      name: row.name,
      number: index + 1,
      allowed: allowed.includes(row.id),
    })),
    seat:
      computers && computerId
        ? agentInComputer(db, computers, computerId, {
            agentId: agent.id,
            memberId: away?.memberId ?? agent.memberId,
          })
        : null,
  };
}

/** A sub-agent only runs on a provider of the workspace, named once. */
function assertProviders(
  db: Database,
  workspaceId: string,
  delegates: AgentDelegate[],
): void {
  const known = new Set(
    providerTargets(db, workspaceId).map((entry) => entry.name),
  );
  for (const { provider } of delegates) {
    if (!known.delete(provider)) {
      throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
        params: { name: provider },
      });
    }
  }
}

export function requireComputers(computers: Computers | undefined): Computers {
  if (computers) return computers;
  throw new AppError("NO_SPAWNER", "api:errors.noSpawner");
}

/**
 * The switch: on gives every computer, and the first one to a workspace that
 * has none, so there is a screen to see; off takes them all back.
 */
async function switchComputers(
  deps: { db: Database; vault: Vault; computers: Computers | undefined },
  agent: ReturnType<typeof agentOf> & { enabled: boolean },
): Promise<void> {
  const { db } = deps;
  if (
    agent.enabled &&
    workspaceComputerIds(db, agent.workspaceId).length === 0
  ) {
    addComputer(db, agent.workspaceId);
    deps.computers?.added(agent.workspaceId);
  }
  await writeComputers(deps, {
    workspaceId: agent.workspaceId,
    memberId: agent.memberId,
    path: agent.filePath,
    computers: () =>
      agent.enabled ? workspaceComputerIds(db, agent.workspaceId) : [],
  });
}

/** An agent's computer: its power-zone settings. */
export function computerRoutes(
  db: Database,
  vault: Vault,
  computers: Computers | undefined,
) {
  return new Hono<SessionEnv>()
    .get("/agents/:id/computer", async (context) => {
      const agent = agentOf(db, context.var.userId, context.req.param("id"));
      return context.json(await status(db, computers, agent));
    })
    .put(
      "/agents/:id/computer",
      jsonBody(computerSettingsSchema),
      async (context) => {
        const agent = agentToChange(
          db,
          context.var.userId,
          context.req.param("id"),
        );
        const { enabled, access } = context.req.valid("json");
        if (enabled) requireComputers(computers);
        const { header } = await changeAgentFile(agent.filePath, (file) => {
          const { access: _access, ...rest } = file.header;
          return {
            ...file,
            header: { ...rest, ...(access === "ask" && { access }) },
          };
        });
        if (enabled !== (header.computer === true)) {
          await switchComputers(
            { db, vault, computers },
            { ...agent, enabled },
          );
        }
        // Without the right, the agent's next actions are refused.
        return context.json(await status(db, computers, agent));
      },
    )
    .put(
      "/agents/:id/delegates",
      jsonBody(delegateSettingsSchema),
      async (context) => {
        const agent = agentToChange(
          db,
          context.var.userId,
          context.req.param("id"),
        );
        const { delegates } = context.req.valid("json");
        assertProviders(db, agent.workspaceId, delegates);
        await changeAgentFile(agent.filePath, (file) => {
          const { delegates: _previous, ...rest } = file.header;
          const header = {
            ...rest,
            ...(delegates.length > 0 && { delegates }),
          };
          return { ...file, header };
        });
        return context.json({ delegates });
      },
    );
}
