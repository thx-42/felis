import { rm } from "node:fs/promises";
import type {
  AgentDetail,
  AgentFile,
  CreateAgent,
  CreateAgentResponse,
  UpdateAgent,
} from "@felis/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import { createGeneralRoom, leadSilentRoom } from "../chat/general-room.ts";
import { isRoom } from "../chat/room-kind.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, channel, handle, member, provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { followHeartbeat } from "../proactive/follow-heartbeat.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";
import { assertMayChangeAgent } from "../roles/role-guard.ts";
import { agentFilePath, writeAgentFile } from "./agent-store.ts";
import { changeAgentFile } from "./change-agent-file.ts";
import { withReservedHandle } from "./reserve-handle.ts";
import { insertSeat, workspacesOf } from "./seat.ts";

type NewAgent = CreateAgent & {
  nascent?: true;
  /** Makes it this user's personal agent. */
  ownerUserId?: string | undefined;
};

type AgentRow = {
  id: string;
  workspaceId: string;
  handle: string;
  filePath: string;
};

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

function assertProvider(db: Database, workspaceId: string, name: string): void {
  const found = db
    .select({ id: provider.id })
    .from(provider)
    .where(and(eq(provider.workspaceId, workspaceId), eq(provider.name, name)))
    .get();
  if (!found) {
    throw new AppError("UNKNOWN_PROVIDER", "agents:errors.unknownProvider", {
      params: { name },
    });
  }
}

export function loadAgentForUser(
  db: Database,
  userId: string,
  agentId: string,
): AgentRow {
  const row = db
    .select({
      id: agent.id,
      workspaceId: agent.workspaceId,
      handle: agent.handle,
      filePath: agent.filePath,
    })
    .from(agent)
    .innerJoin(
      member,
      and(eq(member.workspaceId, agent.workspaceId), eq(member.userId, userId)),
    )
    .where(
      and(
        eq(agent.id, agentId),
        isNull(agent.retiredAt),
        // A personal agent is its human's alone.
        or(isNull(agent.ownerUserId), eq(agent.ownerUserId, userId)),
      ),
    )
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  }
  return row;
}

/** The same, for a human who changes it: their roles and a lock decide (D-244). */
export function loadAgentToChange(
  db: Database,
  userId: string,
  agentId: string,
): AgentRow {
  const row = loadAgentForUser(db, userId, agentId);
  assertMayChangeAgent(db, userId, agentId);
  return row;
}

async function discardFile(filePath: string, cause: unknown): Promise<never> {
  try {
    await rm(filePath, { force: true });
  } catch (cleanupError) {
    throw new AppError(
      "AGENT_CREATE_FAILED",
      "agents:errors.createFailedCleanup",
      { cause: new AggregateError([cause, cleanupError]) },
    );
  }
  throw new AppError("AGENT_CREATE_FAILED", "agents:errors.createFailed", {
    cause,
  });
}

/** The silent room it leads, or a new one for a workspace that has none. */
function roomLedBy(tx: Transaction, workspaceId: string, memberId: string) {
  const silent = leadSilentRoom(tx, workspaceId, memberId);
  if (silent) return silent;
  const hasRoom = tx
    .select({ id: channel.id })
    .from(channel)
    .where(and(eq(channel.workspaceId, workspaceId), isRoom()))
    .get();
  if (hasRoom) return undefined;
  createGeneralRoom(tx, {
    workspaceId,
    locale: workspaceLocale(tx, workspaceId),
    memberId,
  });
  return leadSilentRoom(tx, workspaceId, memberId);
}

async function writeAndInsert(
  db: Database,
  dataDir: string,
  workspaceId: string,
  input: NewAgent,
): Promise<CreateAgentResponse> {
  assertProvider(db, workspaceId, input.provider);

  const id = newId();
  const filePath = agentFilePath(dataDir, workspaceId, input.handle);
  const effort = input.nascent && aiSettingsOf(db, workspaceId).defaultEffort;
  const file: AgentFile = {
    header: {
      handle: input.handle,
      provider: input.provider,
      model: input.model,
      name: input.name,
      ...(input.title ? { title: input.title } : {}),
      description: input.description,
      appearance: input.appearance,
      ...(input.nascent && { nascent: true }),
      ...(effort && { effort }),
    },
    body: input.body,
  };
  await writeAgentFile(filePath, file);

  try {
    return db.transaction((tx) => {
      tx.insert(handle).values({ handle: input.handle, agentId: id }).run();
      const { ownerUserId } = input;
      tx.insert(agent)
        .values({
          id,
          workspaceId,
          handle: input.handle,
          filePath,
          ownerUserId,
        })
        .run();
      const memberId = insertSeat(tx, workspaceId, id);
      for (const other of ownerUserId ? workspacesOf(tx, ownerUserId) : []) {
        if (other !== workspaceId) insertSeat(tx, other, id);
      }
      return { id, ...roomLedBy(tx, workspaceId, memberId) };
    });
  } catch (cause) {
    return discardFile(filePath, cause);
  }
}

export async function createAgent(
  db: Database,
  dataDir: string,
  workspaceId: string,
  input: NewAgent,
): Promise<CreateAgentResponse> {
  return withReservedHandle(db, input.handle, () =>
    writeAndInsert(db, dataDir, workspaceId, input),
  );
}

function updatedFile(current: AgentFile, input: UpdateAgent): AgentFile {
  const {
    title: _title,
    effort: _effort,
    effortMax: _effortMax,
    idleReview: prevIdleReview,
    initiativeWhen: prevWhen,
    quietNights: prevNights,
    memoryRoom: prevRoom,
    statusShown: prevShown,
    statusNote: prevNote,
    ...header
  } = current.header;
  const nextIdleReview =
    input.idleReview !== undefined ? input.idleReview : prevIdleReview;
  const when =
    input.initiativeWhen === undefined ? prevWhen : input.initiativeWhen;
  const nights = input.quietNights ?? prevNights;
  const room = input.memoryRoom ?? prevRoom;
  const shown = input.statusShown ?? prevShown;
  const note = input.statusNote ?? prevNote;
  return {
    header: {
      ...header,
      ...(when && { initiativeWhen: when }),
      ...(nights && { quietNights: true as const }),
      ...(room && room !== "medium" && { memoryRoom: room }),
      ...(shown && shown !== "auto" && { statusShown: shown }),
      ...(note && { statusNote: note }),
      ...(input.title ? { title: input.title } : {}),
      ...(input.effort ? { effort: input.effort } : {}),
      ...(input.effort === "auto" && input.effortMax
        ? { effortMax: input.effortMax }
        : {}),
      ...(nextIdleReview && nextIdleReview !== "discreet"
        ? { idleReview: nextIdleReview }
        : {}),
      name: input.name,
      description: input.description,
      appearance: input.appearance,
      provider: input.provider,
      model: input.model,
    },
    body: input.body,
  };
}

export async function updateAgent(
  db: Database,
  userId: string,
  agentId: string,
  input: UpdateAgent,
): Promise<AgentDetail> {
  const row = loadAgentToChange(db, userId, agentId);
  const file = await changeAgentFile(row.filePath, (current) => {
    // A provider since deleted must not stop the rest from being changed.
    if (input.provider !== current.header.provider) {
      assertProvider(db, row.workspaceId, input.provider);
    }
    return updatedFile(current, input);
  });
  const seat = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, row.id), eq(member.workspaceId, row.workspaceId)),
    )
    .get();
  // Quiet nights move its visits.
  if (seat) {
    const target = { workspaceId: row.workspaceId, memberId: seat.id };
    followHeartbeat(db, target, file.header);
  }
  return { id: row.id, workspaceId: row.workspaceId, file };
}
