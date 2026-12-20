import type { PersonCode } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireRight } from "../roles/role-guard.ts";
import { giveRole } from "../roles/role-store.ts";
import { readerOf } from "./card-merge.ts";
import { cardInWorkspace } from "./card-rows.ts";
import { codeFor, insertPerson } from "./members.ts";

type Asker = { db: Database; userId: string; workspaceId: string };

/** The card's member when it is still without an account; else an error. */
function personWithoutAccount(db: Database, memberId: string): string {
  const row = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.id, memberId),
        isNull(member.userId),
        isNull(member.agentId),
      ),
    )
    .get();
  if (!row) throw new AppError("INVALID_REQUEST", "api:errors.cardHasAccount");
  return row.id;
}

/**
 * From a person's card, the code they send an agent from a messaging app. A
 * card of someone not yet a member makes them one, with the role chosen; only
 * a card no member reads alone may, so nobody's private card is shown to the
 * person it is about.
 */
export function connectCard(
  asker: Asker,
  cardId: string,
  roleId: string | null,
): PersonCode {
  const { db, workspaceId } = asker;
  const self = requireRight(db, asker.userId, workspaceId, "workspace");
  const row = cardInWorkspace(db, workspaceId, cardId);
  if (row.kind === "member" && row.memberId !== null) {
    return codeFor(db, workspaceId, personWithoutAccount(db, row.memberId));
  }
  if (row.kind !== "person") {
    throw new AppError("INVALID_REQUEST", "api:errors.cardNotPerson");
  }
  if (readerOf(row) !== null) {
    throw new AppError("INVALID_REQUEST", "api:errors.cardConnectPrivate");
  }
  const memberId = db.transaction(() => {
    const id = insertPerson(db, workspaceId, row.name.slice(0, 80));
    if (roleId !== null) {
      giveRole({ db, workspaceId, memberId: self.id }, id, roleId);
    }
    db.update(card)
      .set({ kind: "member", memberId: id, status: "confirmed" })
      .where(eq(card.id, row.id))
      .run();
    return id;
  });
  return codeFor(db, workspaceId, memberId);
}
