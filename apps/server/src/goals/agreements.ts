import type { GoalAgreement } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { goalAgreement, goalAgreementParty } from "../db/schema.ts";

export function agreementsOf(db: Database, rootId: string): GoalAgreement[] {
  return db
    .select()
    .from(goalAgreement)
    .where(eq(goalAgreement.goalId, rootId))
    .orderBy(asc(goalAgreement.id))
    .all()
    .map((row) => ({
      id: row.id,
      title: row.title,
      body: row.bodyMd,
      byMemberId: row.byMemberId,
      decided: row.decided,
      decidedByMemberId: row.decidedByMemberId ?? null,
      parties: db
        .select({
          memberId: goalAgreementParty.memberId,
          accepted: goalAgreementParty.accepted,
        })
        .from(goalAgreementParty)
        .where(eq(goalAgreementParty.agreementId, row.id))
        .all(),
    }));
}

const sameTitle = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

export function agreementTitled(
  db: Database,
  rootId: string,
  title: string,
): GoalAgreement | undefined {
  return agreementsOf(db, rootId).find((one) => sameTitle(one.title, title));
}

export const inForce = (one: GoalAgreement) =>
  one.decided || one.parties.every((party) => party.accepted);

/**
 * Writes an agreement, or changes the one of the same title: everyone else it
 * concerns has to accept it again, unless the chief settles it.
 */
export function writeAgreement(
  db: Database,
  rootId: string,
  input: {
    title: string;
    body: string;
    by: string;
    parties: readonly string[];
    decided: boolean;
  },
): void {
  const known = agreementTitled(db, rootId, input.title);
  const id = known?.id ?? newId();
  const values = {
    bodyMd: input.body,
    byMemberId: input.by,
    decided: input.decided,
    decidedByMemberId: input.decided ? input.by : null,
    updatedAt: new Date(),
  };
  db.transaction(() => {
    if (known) {
      db.update(goalAgreement)
        .set(values)
        .where(eq(goalAgreement.id, id))
        .run();
      db.delete(goalAgreementParty)
        .where(eq(goalAgreementParty.agreementId, id))
        .run();
    } else {
      db.insert(goalAgreement)
        .values({ id, goalId: rootId, title: input.title, ...values })
        .run();
    }
    for (const memberId of new Set(input.parties)) {
      db.insert(goalAgreementParty)
        .values({
          agreementId: id,
          memberId,
          accepted: input.decided || memberId === input.by,
        })
        .run();
    }
  });
}

/** A human settles it for the missing parties. */
export function decideAgreement(
  db: Database,
  rootId: string,
  agreementId: string,
  memberId: string,
): boolean {
  const found = db
    .select()
    .from(goalAgreement)
    .where(
      and(eq(goalAgreement.id, agreementId), eq(goalAgreement.goalId, rootId)),
    )
    .get();
  if (!found) return false;
  db.update(goalAgreement)
    .set({
      decided: true,
      decidedByMemberId: memberId,
      updatedAt: new Date(),
    })
    .where(eq(goalAgreement.id, agreementId))
    .run();
  return true;
}

export function acceptAgreement(
  db: Database,
  agreementId: string,
  memberId: string,
): void {
  db.update(goalAgreementParty)
    .set({ accepted: true })
    .where(
      and(
        eq(goalAgreementParty.agreementId, agreementId),
        eq(goalAgreementParty.memberId, memberId),
      ),
    )
    .run();
}
