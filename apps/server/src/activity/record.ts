import type { ActivityAllowedBy, ActivityKind } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { activityEntry, member, run } from "../db/schema.ts";
import type { SecretRegistry } from "../secret-registry.ts";

/** What can hide secret values: the registry, or the vault in front of it. */
export type Masker = Pick<SecretRegistry, "mask">;

/** Every string inside a value, masked: a secret never reaches the log. */
export function maskDeep(registry: Masker, value: unknown): unknown {
  if (typeof value === "string") return registry.mask(value);
  if (Array.isArray(value)) return value.map((v) => maskDeep(registry, v));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, maskDeep(registry, v)]),
    );
  }
  return value;
}

/** The member, in this workspace, of the human a run works for (D-226, D-296). */
export function requesterMemberOf(
  db: Database,
  runId: string | undefined,
  workspaceId: string,
): string | null {
  if (!runId) return null;
  return (
    db
      .select({ id: member.id })
      .from(run)
      .innerJoin(
        member,
        and(
          eq(member.id, run.requesterMemberId),
          eq(member.workspaceId, workspaceId),
        ),
      )
      .where(eq(run.id, runId))
      .get()?.id ?? null
  );
}

export type ChangeEntry = {
  workspaceId: string;
  agentMemberId: string | null;
  forMemberId: string | null;
  kind: Exclude<ActivityKind, "tool" | "command" | "denied">;
  objectType: string;
  objectId: string;
  summaryKey: string;
  summaryParams: Record<string, string>;
  before?: unknown;
  after?: unknown;
  allowedBy: ActivityAllowedBy | null;
  toolCallId?: string | undefined;
  at?: Date | undefined;
};

/** Writes one line of the log; nothing ever rewrites it. */
export function recordChange(
  db: Database,
  registry: Masker,
  entry: ChangeEntry,
): void {
  const mask = (value: unknown) =>
    value === undefined ? null : maskDeep(registry, value);
  db.insert(activityEntry)
    .values({
      id: newId(),
      workspaceId: entry.workspaceId,
      at: entry.at ?? new Date(),
      agentMemberId: entry.agentMemberId,
      forMemberId: entry.forMemberId,
      kind: entry.kind,
      objectType: entry.objectType,
      objectId: entry.objectId,
      summaryKey: entry.summaryKey,
      summaryParams: Object.fromEntries(
        Object.entries(entry.summaryParams).map(([key, value]) => [
          key,
          registry.mask(value),
        ]),
      ),
      before: mask(entry.before),
      after: mask(entry.after),
      allowedBy: entry.allowedBy,
      toolCallId: entry.toolCallId ?? null,
    })
    .run();
}

/** What an agent tool needs to write the log, beside its own `where`. */
export type ActivityWhere = {
  db: Database;
  registry: Masker;
  workspaceId: string;
  agentMemberId: string;
  runId?: string | undefined;
  toolCallId?: string | undefined;
};

/** A change made by an agent's tool call, allowed by its own powers. */
export function recordAgentChange(
  where: ActivityWhere,
  change: Pick<
    ChangeEntry,
    "kind" | "objectType" | "objectId" | "summaryKey" | "summaryParams"
  > & { before?: unknown; after?: unknown },
): void {
  recordChange(where.db, where.registry, {
    ...change,
    workspaceId: where.workspaceId,
    agentMemberId: where.agentMemberId,
    forMemberId: requesterMemberOf(where.db, where.runId, where.workspaceId),
    allowedBy: { type: "rule" },
    toolCallId: where.toolCallId,
  });
}
