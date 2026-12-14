import type { ComputerSeat } from "@felis/shared";
import { and, asc, desc, eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, agentSeat, computer, member } from "../db/schema.ts";
import { agentRights } from "./set-rights.ts";

export type AgentSeat = typeof agentSeat.$inferSelect;

/** A handle as a Linux user name; "agent" when nothing of it is left. */
export function userNameOf(handle: string): string {
  const name = handle
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 31);
  return name || "agent";
}

export function findSeat(
  db: Database,
  computerId: string,
  memberId: string,
): AgentSeat | undefined {
  return db
    .select()
    .from(agentSeat)
    .where(
      and(
        eq(agentSeat.computerId, computerId),
        eq(agentSeat.memberId, memberId),
      ),
    )
    .get();
}

export function seatById(db: Database, id: string): AgentSeat | undefined {
  return db.select().from(agentSeat).where(eq(agentSeat.id, id)).get();
}

/** Where the agent worked last, hence where its files and sign-ins are. */
export function lastSeat(
  db: Database,
  memberId: string,
): AgentSeat | undefined {
  return db
    .select({ seat: agentSeat })
    .from(agentSeat)
    .innerJoin(computer, eq(computer.id, agentSeat.computerId))
    .where(eq(agentSeat.memberId, memberId))
    .orderBy(
      desc(agentSeat.lastUsedAt),
      asc(computer.createdAt),
      asc(computer.id),
    )
    .limit(1)
    .get()?.seat;
}

export function seatsIn(db: Database, computerId: string): AgentSeat[] {
  return db
    .select()
    .from(agentSeat)
    .where(eq(agentSeat.computerId, computerId))
    .orderBy(asc(agentSeat.lastUsedAt))
    .all();
}

/** The agent's seat in this computer, made the first time it comes. */
export function takeSeat(
  db: Database,
  computerId: string,
  memberId: string,
  inherits = false,
): AgentSeat {
  const found = findSeat(db, computerId, memberId);
  if (found) return found;
  const last = db
    .select({ number: agentSeat.number })
    .from(agentSeat)
    .where(eq(agentSeat.computerId, computerId))
    .orderBy(desc(agentSeat.number))
    .limit(1)
    .get();
  const named = db
    .select({ handle: agent.handle })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, memberId))
    .get();
  const now = new Date();
  return db
    .insert(agentSeat)
    .values({
      id: newId(),
      computerId,
      memberId,
      number: (last?.number ?? 0) + 1,
      name: userNameOf(named?.handle ?? ""),
      inherits,
      asleepAt: now,
      // Handed down by the update, and not used since.
      lastUsedAt: inherits ? new Date(0) : now,
    })
    .returning()
    .get();
}

export function updateSeat(
  db: Database,
  seatId: string,
  changes: Partial<Pick<AgentSeat, "asleepAt" | "lastUsedAt">>,
): void {
  db.update(agentSeat).set(changes).where(eq(agentSeat.id, seatId)).run();
}

/** The seat as the spawner knows it. */
export function seatRef(seat: AgentSeat): ComputerSeat {
  return { number: seat.number, name: seat.name, inherits: seat.inherits };
}

/**
 * Computers from before the seats, once: each agent allowed there gets its own,
 * with a copy of the sessions it shared until now.
 */
export async function seatCurrentAgents(
  db: Database,
  logger: Logger,
): Promise<void> {
  const pending = db
    .select()
    .from(computer)
    .where(eq(computer.seatsPending, true))
    .all();
  for (const row of pending) {
    const all = db
      .select({ id: computer.id })
      .from(computer)
      .where(eq(computer.workspaceId, row.workspaceId))
      .all()
      .map((entry) => entry.id);
    const rights = await agentRights(db, row.workspaceId, all);
    db.transaction((tx) => {
      for (const right of rights) {
        if (right.allowed.includes(row.id)) {
          takeSeat(tx, row.id, right.memberId, true);
        }
      }
      tx.update(computer)
        .set({ seatsPending: false })
        .where(eq(computer.id, row.id))
        .run();
    });
    logger.info({ computerId: row.id }, "Agents seated in their computer");
  }
}
