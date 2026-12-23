import {
  type AgentFile,
  agentAppearanceSchema,
  catPalette,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, agentChange, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { leaveOrg } from "../org/leave-org.ts";
import { setPlace } from "../org/org-store.ts";
import { followHeartbeat } from "../proactive/follow-heartbeat.ts";
import { teamLedBy } from "../roles/agent-powers.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { assertAgentUnlocked } from "../roles/role-guard.ts";
import { parseAgentFile, serializeAgentFile } from "./agent-file.ts";
import { readAgentFile } from "./agent-store.ts";
import { changeAgentFile } from "./change-agent-file.ts";
import { createAgent } from "./create-agent.ts";
import { mergeChange } from "./merge-change.ts";
import { insertSeat, workspacesOf } from "./seat.ts";

type Change = typeof agentChange.$inferSelect;
type Where = { db: Database; dataDir: string; workspaceId: string };

/** A report starts with a coat colour of its own, picked from its handle. */
export function reportAppearance(handle: string) {
  const sum = [...handle].reduce(
    (total, char) => total + char.charCodeAt(0),
    0,
  );
  const coat = catPalette[sum % catPalette.length] ?? catPalette[0];
  return agentAppearanceSchema.parse({ hue: coat.hue, pattern: "solid" });
}

function agentRow(db: Database, agentId: string | null) {
  const row = agentId
    ? db.select().from(agent).where(eq(agent.id, agentId)).get()
    : undefined;
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.changeAgentGone");
  return row;
}

/** The agent's member in a workspace. */
function seatAt(db: Database, agentId: string, workspaceId: string) {
  return db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, agentId), eq(member.workspaceId, workspaceId)),
    )
    .get();
}

async function createFrom(
  where: Where,
  md: string,
  chiefMemberId: string,
): Promise<string> {
  const { header, body } = parseAgentFile(md);
  const created = await createAgent(
    where.db,
    where.dataDir,
    where.workspaceId,
    {
      handle: header.handle,
      name: header.name,
      description: header.description,
      appearance: header.appearance,
      provider: header.provider,
      model: header.model,
      body,
    },
  );
  // What the chief wrote, which a human's form would not.
  const row = agentRow(where.db, created.id);
  await changeAgentFile(row.filePath, () => parseAgentFile(md));
  // It joins its chief's team; made by another, it answers to its maker.
  const seat = seatAt(where.db, created.id, where.workspaceId);
  if (seat) {
    const book = readRoleBook(where.db, where.workspaceId);
    const groupId = teamLedBy(book, chiefMemberId)?.id ?? null;
    setPlace(where.db, where.workspaceId, seat.id, {
      reportsTo: chiefMemberId,
      groupId,
    });
  }
  return created.id;
}

/** A personal agent back among those its human joined meanwhile (D-112). */
function seatEverywhere(db: Database, row: typeof agent.$inferSelect): void {
  const { ownerUserId, id } = row;
  if (ownerUserId === null) return;
  db.transaction((tx) => {
    for (const workspaceId of workspacesOf(tx, ownerUserId)) {
      if (!seatAt(db, id, workspaceId)) insertSeat(tx, workspaceId, id);
    }
  });
}

/** Out of the lists, the org chart and the schedule, or back in them. */
async function setRetired(
  where: Where,
  row: typeof agent.$inferSelect,
  retired: boolean,
) {
  const { db } = where;
  db.update(agent)
    .set({ retiredAt: retired ? new Date() : null })
    .where(eq(agent.id, row.id))
    .run();
  if (retired) leaveOrg(db, row.id);
  else seatEverywhere(db, row);
  const seat = seatAt(db, row.id, row.workspaceId);
  if (!seat) return;
  const target = { workspaceId: row.workspaceId, memberId: seat.id };
  const { header } = await readAgentFile(row.filePath);
  followHeartbeat(db, target, retired ? null : header.heartbeat);
}

/** Makes the change real; returns the agent it is about. */
async function apply(where: Where, change: Change): Promise<string> {
  if (change.kind === "create") {
    return createFrom(where, change.after ?? "", change.chiefMemberId);
  }
  const row = agentRow(where.db, change.agentId);
  // Locked since it was asked: the team stays as it is (D-244).
  assertAgentUnlocked(where.db, row.id);
  if (change.kind === "retire") await setRetired(where, row, true);
  else {
    const before = parseAgentFile(change.before ?? "");
    const after = parseAgentFile(change.after ?? "");
    await changeAgentFile(row.filePath, (now) =>
      mergeChange(now, { before, after }),
    );
  }
  return row.id;
}

/** Records what a chief does; applied at once unless a human must say yes. */
export async function recordChange(
  where: Where,
  input: {
    chiefMemberId: string;
    kind: Change["kind"];
    agentId?: string | undefined;
    before?: AgentFile | undefined;
    after?: AgentFile | undefined;
    waits: boolean;
  },
): Promise<Change> {
  const change: Change = {
    id: newId(),
    workspaceId: where.workspaceId,
    chiefMemberId: input.chiefMemberId,
    kind: input.kind,
    agentId: input.agentId ?? null,
    before: input.before ? serializeAgentFile(input.before) : null,
    after: input.after ? serializeAgentFile(input.after) : null,
    status: "pending",
    decidedByMemberId: null,
    createdAt: new Date(),
    decidedAt: null,
  };
  if (!input.waits) {
    change.agentId = await apply(where, change);
    change.status = "applied";
    change.decidedAt = new Date();
  }
  where.db.insert(agentChange).values(change).run();
  return change;
}

function changeIn(where: Where, id: string, status: Change["status"]) {
  const row = where.db
    .select()
    .from(agentChange)
    .where(
      and(
        eq(agentChange.id, id),
        eq(agentChange.workspaceId, where.workspaceId),
        eq(agentChange.status, status),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.changeNotFound");
  return row;
}

function mark(
  where: Where,
  id: string,
  set: Partial<Pick<Change, "status" | "agentId" | "decidedByMemberId">>,
) {
  where.db
    .update(agentChange)
    .set({ ...set, decidedAt: new Date() })
    .where(eq(agentChange.id, id))
    .run();
}

/** A human's answer to a change that waited for them. */
export async function decideChange(
  where: Where,
  input: { changeId: string; memberId: string; accepted: boolean },
): Promise<void> {
  const change = changeIn(where, input.changeId, "pending");
  if (!input.accepted) {
    mark(where, change.id, {
      status: "declined",
      decidedByMemberId: input.memberId,
    });
    return;
  }
  const agentId = await apply(where, change);
  mark(where, change.id, {
    status: "applied",
    agentId,
    decidedByMemberId: input.memberId,
  });
}

/** « Annuler »: what it changed as it was, the created agent retired, the retired one back. */
export async function undoChange(
  where: Where,
  input: { changeId: string; memberId: string },
): Promise<void> {
  const change = changeIn(where, input.changeId, "applied");
  const row = agentRow(where.db, change.agentId);
  assertAgentUnlocked(where.db, row.id);
  if (change.kind === "create") await setRetired(where, row, true);
  if (change.kind === "retire") await setRetired(where, row, false);
  if (change.kind === "update") {
    const before = parseAgentFile(change.before ?? "");
    const after = parseAgentFile(change.after ?? "");
    await changeAgentFile(row.filePath, (now) =>
      mergeChange(now, { before: after, after: before, force: true }),
    );
  }
  mark(where, change.id, {
    status: "undone",
    decidedByMemberId: input.memberId,
  });
}

export async function currentFile(db: Database, agentId: string) {
  return readAgentFile(agentRow(db, agentId).filePath);
}
