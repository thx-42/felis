import { and, eq, inArray, isNull } from "drizzle-orm";
import { contextMessages } from "../chat/lineage.ts";
import type { Database } from "../db/database.ts";
import { member, provider, user, workspace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { goalOf, goalOfThread } from "../goals/goal-rows.ts";

export type ProviderRow = typeof provider.$inferSelect;

/** The account a provider stands on: itself, or the one lent to it. */
export function sourceOf(db: Database, row: ProviderRow): ProviderRow {
  if (row.lentFromId === null) return row;
  const source = db
    .select()
    .from(provider)
    .where(eq(provider.id, row.lentFromId))
    .get();
  if (!source) {
    throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
      params: { name: row.name },
    });
  }
  return source;
}

/** Whose own space holds this account, and what they are called. */
export function ownerOf(db: Database, source: ProviderRow) {
  return db
    .select({ id: user.id, name: user.name })
    .from(workspace)
    .innerJoin(user, eq(user.id, workspace.ownerUserId))
    .where(eq(workspace.id, source.workspaceId))
    .get();
}

/** Who spoke: a member, and their account when they have one (D-296). */
export type Speaker = { memberId: string | null; userId: string | null };

/**
 * The human a thread is being answered for: whoever spoke last in what the
 * agent reads, with or without a felis account. Hidden asks are written in a
 * member's name without anyone typing them, so they do not count. Nobody when
 * agents work on their own.
 */
export function speakerMemberIn(
  db: Database,
  threadId: string,
): Speaker | undefined {
  // A goal works for whoever launched it, though nobody speaks there (D-232).
  const working = goalOfThread(db, threadId);
  if (working) {
    const userId = goalOf(db, working.rootId)?.requesterUserId;
    return userId ? { memberId: null, userId } : undefined;
  }
  const spoken = contextMessages(db, threadId).filter((entry) => !entry.hidden);
  if (spoken.length === 0) return undefined;
  const humans = new Map(
    db
      .select({ id: member.id, userId: member.userId, agentId: member.agentId })
      .from(member)
      .where(
        inArray(member.id, [
          ...new Set(spoken.map((entry) => entry.authorMemberId)),
        ]),
      )
      .all()
      .flatMap((row) =>
        row.agentId === null
          ? [[row.id, { memberId: row.id, userId: row.userId }] as const]
          : [],
      ),
  );
  return spoken
    .map((entry) => humans.get(entry.authorMemberId))
    .findLast((found) => found !== undefined);
}

/**
 * The account of that human. A person without one is still the last to have
 * spoken: the request is never put on whoever spoke before them.
 */
export function speakerIn(db: Database, threadId: string): string | undefined {
  return speakerMemberIn(db, threadId)?.userId ?? undefined;
}

/**
 * Who a model is paid for: the speaker's account, null when they have none,
 * undefined when nobody speaks. The two differ for a lent account (D-213).
 */
export function payerIn(
  db: Database,
  threadId: string,
): string | null | undefined {
  return speakerMemberIn(db, threadId)?.userId;
}

/** The speaker's own account of the same service, from their space. */
function ownAccount(
  db: Database,
  userId: string,
  like: ProviderRow,
): ProviderRow | undefined {
  return db
    .select({ row: provider })
    .from(provider)
    .innerJoin(workspace, eq(workspace.id, provider.workspaceId))
    .where(
      and(
        eq(workspace.ownerUserId, userId),
        eq(provider.preset, like.preset),
        // Another address is another service.
        eq(provider.baseUrl, like.baseUrl),
        isNull(provider.lentFromId),
      ),
    )
    .get()?.row;
}

/**
 * The credentials a provider is used with, for this human (D-213). A workspace
 * account serves everyone. A lent one serves everyone only if its owner allows
 * it; otherwise the others think with their own account of the same service.
 */
export function accountFor(
  db: Database,
  row: ProviderRow,
  /** Null: someone without an account asks. Undefined: nobody does. */
  userId: string | null | undefined,
): ProviderRow {
  if (row.lentFromId === null) return row;
  const source = sourceOf(db, row);
  const owner = ownerOf(db, source);
  const stillThere =
    owner &&
    db
      .select({ id: member.id })
      .from(member)
      .where(
        and(
          eq(member.workspaceId, row.workspaceId),
          eq(member.userId, owner.id),
        ),
      )
      .get();
  if (!stillThere) {
    throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
      params: { name: row.name },
    });
  }
  if (!row.ownerOnly || userId === owner.id) return source;
  // Nobody speaks (scheduled work, agents on their own, a workflow): the
  // owner's account serves it (D-213).
  if (userId === undefined) return source;
  const own = userId === null ? undefined : ownAccount(db, userId, source);
  if (own) return own;
  throw new AppError("PROVIDER_PRIVATE", "providers:errors.private", {
    params: { owner: owner.name, provider: row.name },
  });
}
