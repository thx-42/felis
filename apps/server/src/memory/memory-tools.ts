import {
  type Locale,
  memoryConfidenceSchema,
  memoryTextSchema,
  memoryTypeSchema,
  type SaveMemory,
} from "@felis/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { actsForOwner, requesterOf } from "../agents/personal-guard.ts";
import { isOwnPrivateThread } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { budgeted, budgets, line } from "./memory-block.ts";
import {
  addMemory,
  broughtMemories,
  closedRoomOf,
  findMemory,
  forgetMemory,
  keepHome,
  type MemoryRow,
  memoryIn,
  recalledIn,
  searchMemories,
  updateMemory,
} from "./memory-store.ts";

export const memoryToolNames = [
  "remember",
  "update_memory",
  "forget_memory",
  "search_memory",
];

const scope = z.enum(["shared", "own", "person"]);
/** An agent notes short: a human may write longer ones in the app. */
const shortText = memoryTextSchema.max(160);
const days = z.int().min(1).max(730);

const memorySpecs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  const fields = {
    type: memoryTypeSchema.describe(say("runs:tools.memoryType")),
    confidence: memoryConfidenceSchema
      .optional()
      .describe(say("runs:tools.memoryConfidence")),
    expiresInDays: days.optional().describe(say("runs:tools.memoryDays")),
    pinned: z.boolean().optional().describe(say("runs:tools.memoryPinned")),
  };
  return {
    remember: {
      description: say("runs:tools.remember"),
      inputSchema: z.object({
        text: shortText.describe(say("runs:tools.memoryText")),
        scope: scope.describe(say("runs:tools.memoryScope")),
        ...fields,
      }),
    },
    update_memory: {
      description: say("runs:tools.updateMemory"),
      inputSchema: z.object({
        id: z.string().min(1).max(64),
        text: shortText.optional(),
        type: fields.type.optional(),
        confidence: fields.confidence,
        expiresInDays: fields.expiresInDays,
        pinned: fields.pinned,
      }),
    },
    forget_memory: {
      description: say("runs:tools.forgetMemory"),
      inputSchema: z.object({ id: z.string().min(1).max(64) }),
    },
    search_memory: {
      description: say("runs:tools.searchMemory"),
      inputSchema: z.object({ query: z.string().trim().min(1).max(200) }),
    },
  };
});

export function memoryToolSpecs(locale: Locale) {
  return memorySpecs[locale];
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId: string;
  runId?: string | undefined;
};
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

const inDays = (count: number) =>
  new Date(Date.now() + count * 86_400_000).toISOString();

function remember(where: Where, locale: Locale, raw: unknown): Answer {
  const input = memorySpecs[locale].remember.inputSchema.parse(raw);
  if (input.type === "temporary" && !input.expiresInDays) {
    return say(locale, "runs:model.memory.needsDays", {}, true);
  }
  const about = input.scope === "person" ? who(where) : null;
  if (input.scope === "person" && about === null) {
    return say(locale, "runs:model.memory.noPerson", {}, true);
  }
  // A private conversation has no shared memory: what is kept there is own.
  const kept =
    input.scope === "shared" && isOwnPrivateThread(where.db, where.threadId);
  const own = kept || input.scope !== "shared";
  const data: SaveMemory = {
    ownerMemberId: own ? where.agentMemberId : null,
    type: input.type,
    confidence: input.confidence ?? null,
    pinned: input.pinned ?? false,
    text: input.text,
    expiresAt: input.expiresInDays ? inDays(input.expiresInDays) : null,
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
  });
  if (!isOwnPrivateThread(where.db, where.threadId)) keepHome(where.db, row.id);
  return say(locale, "runs:model.memory.updated", {
    before: row.text,
    after: next.text,
  });
}

function forgotten(where: Where, locale: Locale, raw: unknown): Answer {
  const { id } = memorySpecs[locale].forget_memory.inputSchema.parse(raw);
  const row = memoryIn(where.db, where.workspaceId, id);
  if (!reachable(where, row)) {
    return say(locale, "runs:model.memory.notYours", {}, true);
  }
  forgetMemory(where.db, where.workspaceId, id);
  return say(locale, "runs:model.memory.forgotten", { text: row.text });
}

function found(where: Where, locale: Locale, raw: unknown): Answer {
  const { query } = memorySpecs[locale].search_memory.inputSchema.parse(raw);
  const outside = isOwnPrivateThread(where.db, where.threadId);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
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
      : broughtMemories(where.db, where.agentMemberId, now)
    ).filter((row) =>
      words.every((word) => row.text.toLowerCase().includes(word)),
    ),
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
