import type { setPersonCardNameSchema, z } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardName } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { roleIdsOf } from "../roles/role-book.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import type { CardRow } from "./card-rows.ts";

type SetPersonCardName = z.infer<typeof setPersonCardNameSchema>;

export type NameAudience =
  | { memberId: string; roleIds: readonly string[] }
  | "external";

/** Who the agent is talking to for a member: them and their roles. */
export function memberAudience(
  db: Database,
  memberId: string,
): { memberId: string; roleIds: string[] } {
  return { memberId, roleIds: roleIdsOf(db, memberId) };
}

/**
 * How the agent calls this card for an audience: the listener's own name for
 * them, else one of their roles, else the card's own name (D-299).
 */
export function nameFor(
  db: Database,
  cardId: string,
  audience: NameAudience,
): string {
  const row = db
    .select({ name: card.name })
    .from(card)
    .where(eq(card.id, cardId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const names = db
    .select()
    .from(cardName)
    .where(eq(cardName.cardId, cardId))
    .all();
  const byAudience = new Map(
    names.map((one) => [one.audience, one.value] as const),
  );
  if (audience === "external") {
    return byAudience.get("external") ?? row.name;
  }
  const own = byAudience.get(`member:${audience.memberId}`);
  if (own !== undefined) return own;
  for (const roleId of audience.roleIds) {
    const byRole = byAudience.get(`role:${roleId}`);
    if (byRole !== undefined) return byRole;
  }
  return row.name;
}

export function setCardName(
  actor: CardActor,
  cardRow: CardRow,
  input: SetPersonCardName,
): void {
  const previous = actor.db
    .select({ value: cardName.value })
    .from(cardName)
    .where(
      and(
        eq(cardName.cardId, cardRow.id),
        eq(cardName.audience, input.audience),
      ),
    )
    .get();
  actor.db
    .insert(cardName)
    .values({
      cardId: cardRow.id,
      audience: input.audience,
      value: input.value,
    })
    .onConflictDoUpdate({
      target: [cardName.cardId, cardName.audience],
      set: { value: input.value },
    })
    .run();
  logCardChange(actor, {
    objectId: cardRow.id,
    summaryKey: "nameSet",
    summaryParams: { name: cardRow.name, audience: input.audience },
    ...(previous !== undefined && { before: { value: previous.value } }),
    after: { value: input.value },
  });
}
