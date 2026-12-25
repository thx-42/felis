import { memoriesSchema, memorySchema, saveMemorySchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { ownerOfMember } from "../agents/personal-guard.ts";
import { inChannel } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { channel } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { budgets, injected, isExpired } from "../memory/memory-block.ts";
import {
  addMemory,
  forgetMemory,
  listMemories,
  type MemoryRow,
  memoryIn,
  updateMemory,
} from "../memory/memory-store.ts";
import { ownBudget } from "../memory/own-budget.ts";
import { agentMemoryRoutes } from "./agent-memory.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type MemoryContext = Context<SessionEnv>;

function param(context: MemoryContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function human(db: Database, context: MemoryContext) {
  const workspaceId = param(context, "ws");
  const memberId = requireMember(db, context.var.userId, workspaceId).id;
  return { workspaceId, memberId };
}

/** What was noted in a closed room is for those who see it; private personal notes are for the owner alone. */
function sees(
  db: Database,
  row: MemoryRow,
  memberId: string,
  userId: string,
): boolean {
  if (row.ownerMemberId !== null) {
    const owner = ownerOfMember(db, row.ownerMemberId);
    if (owner !== null && owner !== userId) return false;
  }
  if (row.roomId === null) return true;
  const room = db
    .select()
    .from(channel)
    .where(eq(channel.id, row.roomId))
    .get();
  return room !== undefined && inChannel(db, room, memberId);
}

/** Nobody writes in the memory of someone else's personal agent (D-290). */
function assertMayWrite(
  db: Database,
  userId: string,
  ownerMemberId: string | null,
): void {
  const owner = ownerMemberId ? ownerOfMember(db, ownerMemberId) : null;
  if (owner !== null && owner !== userId) {
    throw new AppError("INVALID_REQUEST", "api:errors.memoryOwner");
  }
}

/** The same, once sure the human may touch the memory the address names. */
function reached(db: Database, context: MemoryContext) {
  const who = human(db, context);
  const row = memoryIn(db, who.workspaceId, param(context, "id"));
  if (!sees(db, row, who.memberId, context.var.userId)) {
    throw new AppError("MEMORY_NOT_FOUND", "api:errors.memoryNotFound");
  }
  return who;
}

export function memoryView(row: MemoryRow, kept: Set<string>, now: Date) {
  return memorySchema.parse({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    expired: isExpired(row, now),
    injected: kept.has(row.id),
  });
}

/** One scope's memories, and which of them are in the prompt right now. */
function list(db: Database, context: MemoryContext) {
  const { workspaceId, memberId } = human(db, context);
  const owner = context.req.query("owner") || null;
  const now = new Date();
  const rows = listMemories(db, { workspaceId, ownerMemberId: owner }).filter(
    (row) => sees(db, row, memberId, context.var.userId),
  );
  const budget = owner === null ? budgets.shared : ownBudget(db, owner);
  const locale = workspaceLocale(db, workspaceId);
  const { kept, used } = injected(rows, budget, now, locale);
  const ids = new Set(kept.map((row) => row.id));
  return context.json(
    memoriesSchema.parse({
      memories: rows.map((row) => memoryView(row, ids, now)),
      usedTokens: used,
      budgetTokens: budget,
    }),
  );
}

const single = (context: MemoryContext, row: MemoryRow, status: 200 | 201) =>
  context.json(memoryView(row, new Set(), new Date()), status);

/** The Memory tab: a human sees, corrects and erases everything (D-092, D-290). */
export function memoryRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .route("/", agentMemoryRoutes(db))
    .get("/workspaces/:ws/memories", (context) => list(db, context))
    .post("/workspaces/:ws/memories", jsonBody(saveMemorySchema), (context) => {
      const { workspaceId, memberId } = human(db, context);
      const input = context.req.valid("json");
      assertMayWrite(db, context.var.userId, input.ownerMemberId);
      const row = addMemory(
        db,
        { workspaceId, authorMemberId: memberId },
        input,
      );
      return single(context, row, 201);
    })
    .put(
      "/workspaces/:ws/memories/:id",
      jsonBody(saveMemorySchema),
      (context) => {
        const { workspaceId } = reached(db, context);
        const input = context.req.valid("json");
        assertMayWrite(db, context.var.userId, input.ownerMemberId);
        const row = updateMemory(db, workspaceId, param(context, "id"), input);
        return single(context, row, 200);
      },
    )
    .delete("/workspaces/:ws/memories/:id", (context) => {
      const { workspaceId } = reached(db, context);
      forgetMemory(db, workspaceId, param(context, "id"));
      return context.body(null, 204);
    });
}
