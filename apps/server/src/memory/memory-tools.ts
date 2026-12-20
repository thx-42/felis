import type { Locale, SaveMemory } from "@felis/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { type ActivityWhere, recordAgentChange } from "../activity/record.ts";
import { actsForOwner, requesterOf } from "../agents/personal-guard.ts";
import { homeMemberOf, isOwnPrivateThread } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { budgeted, budgets, line } from "./memory-block.ts";
import { memorySpecs } from "./memory-specs.ts";
import {
  addMemory,
  broughtMemories,
  closedRoomOf,
  findMemory,
  forgetMemory,
  keepHome,
  type MemoryRow,
  memoryIn,
  rankMemories,
  recalledIn,
  searchMemories,
  updateMemory,
} from "./memory-store.ts";
import { findTravellingMemory } from "./personal-memory.ts";

export { memoryToolNames, memoryToolSpecs } from "./memory-specs.ts";

type Where = ActivityWhere & { threadId: string };
type Answer = { text: string; failed: boolean };

const say = (
  locale: Locale,
  key: TextKey,
  params: Record<string, string> = {},
  failed = false,
): Answer => ({ text: translate(locale, key, params), failed });

const allowed = (where: Where, action: "memory.read" | "memory.write") =>
  authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  }) === "allow";

/** An agent touches the shared memory and its own, never another's. */
function reachable(where: Where, row: MemoryRow): boolean {
  const mine =
    row.ownerMemberId === null || row.ownerMemberId === where.agentMemberId;
  return (
    mine &&
    recalledIn(where.db, where.threadId)(row) &&
    (row.aboutUserId === null || row.aboutUserId === who(where))
  );
}

/** Whether a personal agent works for someone other than its owner. */
function forStranger(where: Where): boolean {
  return (
    where.runId !== undefined &&
    !actsForOwner(where.db, {
      runId: where.runId,
      threadId: where.threadId,
      agentMemberId: where.agentMemberId,
    })
  );
}

/** The human the agent is talking to now, if any. */
function who(where: Where): string | null {
  return where.runId === undefined ? null : requesterOf(where.db, where.runId);
}

/** The last words a human said here: where the memory comes from. */
function source(db: Database, threadId: string) {
  return db
    .select({ id: message.id })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .orderBy(desc(message.createdAt), desc(message.id))
    .get()?.id;
}

/** One line of the log for a memory the agent saved, changed or forgot. */
function logMemory(
  where: Where,
  id: string,
  key: "memorySaved" | "memoryUpdated" | "memoryForgotten",
  change: { before?: string; after?: string },
) {
  recordAgentChange(where, {
    kind: "memory",
    objectType: "memory",
    objectId: id,
    summaryKey: key,
    summaryParams: {
      text: (change.after ?? change.before ?? "").slice(0, 200),
    },
    ...change,
  });
}

const inDays = (count: number) =>
  new Date(Date.now() + count * 86_400_000).toISOString();

function remember(where: Where, locale: Locale, raw: unknown): Answer {
  const input = memorySpecs[locale].remember.inputSchema.parse(raw);
  if (input.type === "temporary" && !input.expiresInDays) {
    return say(locale, "runs:model.memory.needsDays", {}, true);
  }
  const inPrivate = isOwnPrivateThread(where.db, where.threadId);
  // A private conversation has no shared memory and only its owner speaks:
  // everything remembered there is the personal agent's own portable memory.
  const about = !inPrivate && input.scope === "person" ? who(where) : null;
  if (!inPrivate && input.scope === "person" && about === null) {
    return say(locale, "runs:model.memory.noPerson", {}, true);
  }
  const kept = inPrivate && input.scope !== "own";
  const own = kept || input.scope !== "shared";
  const data: SaveMemory = {
    ownerMemberId: own ? where.agentMemberId : null,
    type: input.type,
    confidence: input.confidence ?? null,
    pinned: input.pinned ?? false,
    text: input.text,
    expiresAt: input.expiresInDays ? inDays(input.expiresInDays) : null,
    platformOnly: input.platformOnly ?? false,
  };
  const roomId =
    about === null ? closedRoomOf(where.db, where.threadId) : undefined;
  const row = addMemory(
    where.db,
    {
      workspaceId: where.workspaceId,
      authorMemberId: where.agentMemberId,
      sourceThreadId: where.threadId,
      sourceMessageId: source(where.db, where.threadId),
      ...(about !== null && { aboutUserId: about }),
      ...(roomId && { roomId }),
    },
    data,
  );
  logMemory(where, row.id, "memorySaved", { after: row.text });
  const key = roomId
    ? "runs:model.memory.addedRoom"
    : kept
      ? "runs:model.memory.addedOwn"
      : "runs:model.memory.added";
  return say(locale, key, { id: row.id, text: row.text });
}

function changed(where: Where, locale: Locale, raw: unknown): Answer {
  const input = memorySpecs[locale].update_memory.inputSchema.parse(raw);
  const row = memoryIn(where.db, where.workspaceId, input.id);
  if (!reachable(where, row)) {
    return say(locale, "runs:model.memory.notYours", {}, true);
  }
  // Rewritten from a closed room, a memory read elsewhere would carry it out.
  const room = closedRoomOf(where.db, where.threadId);
  if (room && input.text !== undefined && row.roomId !== room) {
    return say(locale, "runs:model.memory.notFromHere", {}, true);
  }
  const type = input.type ?? row.type;
  const expiresAt = input.expiresInDays
    ? inDays(input.expiresInDays)
    : (row.expiresAt?.toISOString() ?? null);
  if (type === "temporary" && !expiresAt) {
    return say(locale, "runs:model.memory.needsDays", {}, true);
  }
  const next = updateMemory(where.db, where.workspaceId, row.id, {
    ownerMemberId: row.ownerMemberId,
    type,
    confidence: input.confidence ?? row.confidence,
    pinned: input.pinned ?? row.pinned,
    text: input.text ?? row.text,
    expiresAt: type === "temporary" ? expiresAt : null,
    platformOnly: input.platformOnly ?? row.platformOnly,
  });
  if (!isOwnPrivateThread(where.db, where.threadId)) keepHome(where.db, row.id);
  logMemory(where, row.id, "memoryUpdated", {
    before: row.text,
    after: next.text,
  });
  return say(locale, "runs:model.memory.updated", {
    before: row.text,
    after: next.text,
  });
}

function forgotten(where: Where, locale: Locale, raw: unknown): Answer {
  const { id } = memorySpecs[locale].forget_memory.inputSchema.parse(raw);
  const local = findMemory(where.db, where.workspaceId, id);
  if (local) {
    if (!reachable(where, local)) {
      return say(locale, "runs:model.memory.notYours", {}, true);
    }
    forgetMemory(where.db, where.workspaceId, id);
    logMemory(where, id, "memoryForgotten", { before: local.text });
    return say(locale, "runs:model.memory.forgotten", { text: local.text });
  }
  // When away working for its owner, a personal agent may still forget one of its own travelling notes.
  const home = !forStranger(where)
    ? homeMemberOf(where.db, where.agentMemberId)
    : undefined;
  const carried = home ? findTravellingMemory(where.db, home, id) : undefined;
  if (!carried) {
    throw new AppError("MEMORY_NOT_FOUND", "api:errors.memoryNotFound");
  }
  forgetMemory(where.db, carried.workspaceId, id);
  logMemory(where, id, "memoryForgotten", { before: carried.text });
  return say(locale, "runs:model.memory.forgotten", { text: carried.text });
}

function found(where: Where, locale: Locale, raw: unknown): Answer {
  const { query } = memorySpecs[locale].search_memory.inputSchema.parse(raw);
  const outside = isOwnPrivateThread(where.db, where.threadId);
  const now = new Date();
  // The same rule as the memory block: for someone else than its owner, a
  // personal agent's private notes, and what it brought from home, stay out.
  const stranger = forStranger(where);
  const recalled = recalledIn(where.db, where.threadId);
  const rows = [
    ...searchMemories(where.db, {
      ...where,
      query,
      requester: who(where),
      stranger,
      now,
    }),
    ...(stranger
      ? []
      : rankMemories(
          broughtMemories(where.db, where.agentMemberId, now),
          query,
          30,
        )),
  ].filter((row) => !(outside && row.ownerMemberId === null) && recalled(row));
  const kept = budgeted(rows, budgets.search, now, locale);
  return kept.length === 0
    ? say(locale, "runs:model.memory.nothing", { query })
    : { text: kept.map((row) => line(row, locale)).join("\n"), failed: false };
}

/** What a memory call's line shows: the memory itself, not its id. */
export function memorySummary(where: Where, input: unknown): string {
  const parsed = z
    .object({
      text: z.string().optional(),
      id: z.string().optional(),
      query: z.string().optional(),
    })
    .safeParse(input);
  const { text, id, query } = parsed.data ?? {};
  if (text ?? query) return (text ?? query ?? "").slice(0, 200);
  const row = id ? findMemory(where.db, where.workspaceId, id) : undefined;
  return row?.text.slice(0, 200) ?? "";
}

/** The four memory tools: each call shows in the conversation (D-092). */
export function memoryTool(where: Where, name: string, input: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const reading = name === "search_memory";
  if (!allowed(where, reading ? "memory.read" : "memory.write")) {
    return say(locale, "runs:model.refusedByRule", {}, true);
  }
  if (reading) return found(where, locale, input);
  if (name === "remember") return remember(where, locale, input);
  if (name === "update_memory") return changed(where, locale, input);
  return forgotten(where, locale, input);
}
