import { computerControlSchema, computerRightSchema } from "@felis/shared";
import { Hono } from "hono";
import { findSeat, takeSeat } from "../computers/agent-seats.ts";
import { borrowersOf } from "../computers/borrowed.ts";
import type { Computers } from "../computers/service.ts";
import { setComputerRight } from "../computers/set-rights.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { createVault } from "../vault/vault.ts";
import {
  agentAllowed,
  agentOf,
  agentToChange,
  requireComputers,
} from "./computer.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";
import {
  computerFor,
  listComputers,
  workspaceComputerIds,
} from "./workspace-computers.ts";

/** An agent allowed in a computer, both known to the user. */
export async function agentInComputerFor(
  db: Database,
  userId: string,
  computerId: string,
  agentId: string,
) {
  const row = computerFor(db, userId, computerId);
  const agent = agentOf(db, userId, agentId);
  const borrower = borrowersOf(db, userId).find(
    (one) => one.agentId === agent.id && one.workspaceId === row.workspaceId,
  );
  if (borrower) {
    const { workspaceId, memberId } = borrower;
    return { computerId: row.id, workspaceId, memberId };
  }
  const allowed = await agentAllowed(db, agent);
  if (!allowed.includes(row.id)) {
    throw new AppError("NO_COMPUTER", "computers:errors.noneAllowed");
  }
  return {
    computerId: row.id,
    workspaceId: row.workspaceId,
    memberId: agent.memberId,
  };
}

/** One agent in one computer: its right to it, its sleep and its screen. */
export function computerRightRoutes(
  db: Database,
  vault: ReturnType<typeof createVault>,
  computers: Computers | undefined,
) {
  return new Hono<SessionEnv>()
    .put(
      "/computers/:id/agents/:agentId",
      jsonBody(computerRightSchema),
      async (context) => {
        const { userId } = context.var;
        const row = computerFor(db, userId, context.req.param("id"));
        // Someone else's personal agent is not theirs to give computers to.
        const agent = agentToChange(db, userId, context.req.param("agentId"));
        const { workspaceId } = row;
        await setComputerRight(
          { db, vault, computers },
          {
            workspaceId,
            computerId: row.id,
            agentId: agent.id,
            allowed: context.req.valid("json").allowed,
            all: workspaceComputerIds(db, workspaceId),
          },
        );
        return context.json(
          await listComputers(db, computers, { userId, workspaceId }),
        );
      },
    )
    .post(
      "/computers/:id/agents/:agentId/control",
      jsonBody(computerControlSchema),
      async (context) => {
        const { userId } = context.var;
        const { computerId, workspaceId, memberId } = await agentInComputerFor(
          db,
          userId,
          context.req.param("id"),
          context.req.param("agentId"),
        );
        const service = requireComputers(computers);
        const { action } = context.req.valid("json");
        if (action === "wake") {
          await service.wake(computerId, memberId);
        } else if (action === "sleep") {
          const seat = findSeat(db, computerId, memberId);
          if (seat) await service.sleepSeat(seat);
        } else {
          // An agent may have fallen asleep since it asked for a human.
          if (action === "take") await service.wake(computerId, memberId);
          const seat = takeSeat(db, computerId, memberId);
          service.takeOver(seat, action === "take");
        }
        return context.json(
          await listComputers(db, computers, { userId, workspaceId }),
        );
      },
    );
}
