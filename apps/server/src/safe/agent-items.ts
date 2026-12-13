import { totpNow } from "@felis/shared";
import { eq } from "drizzle-orm";
import { seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { safe, safeItem, safeUse } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { enteredRun } from "../guard/entered.ts";
import { type ItemCrypto, openFields, type StoredFields } from "./fields.ts";
import type { ItemRow } from "./items.ts";

type Job = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
};

/** `name` or `name.field` in `{{vault:…}}`. */
export function parseItemRef(ref: string): { name: string; field?: string } {
  const dot = ref.indexOf(".");
  if (dot < 0) return { name: ref };
  return { name: ref.slice(0, dot), field: ref.slice(dot + 1) };
}

/** The fields an agent may name, the first being `{{vault:name}}` alone. */
export const agentFields = {
  login: ["password", "username", "totp"],
  secret: ["value"],
  card: ["number", "holder", "expiry", "cvc"],
  passkey: [],
} as const;

/**
 * The items an agent may use in this run (D-097): those given to it, from a
 * shared vault, or from the personal vault of the human who asked. A personal
 * agent away from home uses none: its tools follow it, no login does (D-229).
 */
export function agentItems(db: Database, job: Job): ItemRow[] {
  if (seatOf(db, job.agentMemberId)?.away) return [];
  const { requester } = enteredRun(db, job);
  const rows = db
    .select({ item: safeItem, kind: safe.kind, owner: safe.ownerUserId })
    .from(safeItem)
    .innerJoin(safe, eq(safe.id, safeItem.safeId))
    .where(eq(safeItem.workspaceId, job.workspaceId))
    .orderBy(safeItem.name)
    .all();
  return rows
    .filter(
      ({ item, kind, owner }) =>
        item.kind !== "passkey" &&
        (item.allAgents || item.agentIds.includes(job.agentMemberId)) &&
        (kind === "shared" || (requester !== null && owner === requester)),
    )
    .map(({ item }) => item);
}

/** An item the agent may use, by the name it wrote. */
export function agentItem(
  db: Database,
  job: Job,
  ref: string,
): ItemRow | undefined {
  const { name, field } = parseItemRef(ref);
  const row = agentItems(db, job).find((item) => item.name === name);
  if (!row) return undefined;
  const fields: readonly string[] = agentFields[row.kind];
  return field === undefined || fields.includes(field) ? row : undefined;
}

function fieldValue(fields: StoredFields, field: string | undefined): string {
  switch (fields.kind) {
    case "login":
      if (field === "username") return fields.username;
      if (field === "totp") {
        if (!fields.totp) break;
        try {
          return totpNow(fields.totp).code;
        } catch (cause) {
          throw new AppError("SAFE_BAD_TOTP", "api:errors.safeBadTotp", {
            cause,
          });
        }
      }
      return fields.password;
    case "secret":
      return fields.value;
    case "card":
      if (field === "holder") return fields.holder;
      if (field === "expiry") return fields.expiry;
      if (field === "cvc") return fields.cvc;
      return fields.number;
    case "passkey":
      break;
  }
  throw new AppError("SECRET_NOT_FOUND", "common:errors.vault.secretNotFound");
}

/** The value, at the very moment of the call that needs it. */
export function agentItemValue(
  deps: { db: Database; crypto: ItemCrypto },
  job: Job,
  ref: string,
): string {
  const row = agentItem(deps.db, job, ref);
  if (!row) {
    throw new AppError(
      "SECRET_NOT_FOUND",
      "common:errors.vault.secretNotFound",
    );
  }
  return fieldValue(openFields(deps.crypto, row), parseItemRef(ref).field);
}

/** Keeps each use on its item, for the item's page. */
export function recordUses(
  db: Database,
  job: Job,
  itemIds: string[],
  outcome: { verdict: "allow" | "block"; reason: string },
): void {
  const createdAt = new Date();
  for (const itemId of new Set(itemIds)) {
    db.insert(safeUse)
      .values({
        id: newId(),
        itemId,
        agentMemberId: job.agentMemberId,
        runId: job.runId,
        threadId: job.threadId,
        ...outcome,
        createdAt,
      })
      .run();
  }
}
