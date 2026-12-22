import { and, eq, isNull } from "drizzle-orm";
import { member, user } from "../db/schema.ts";
import type { CardActor } from "./card-log.ts";
import { ensureMemberCards } from "./card-store.ts";
import { sameFullName } from "./same-name.ts";

/**
 * Members get their card when someone opens People. A file read before that and
 * naming one of them must find that card, not make a second one.
 */
export function ensureNamedMembers(
  actor: CardActor,
  names: readonly string[],
): void {
  const humans = actor.db
    .select({ user: user.name, person: member.displayName })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .where(
      and(eq(member.workspaceId, actor.workspaceId), isNull(member.agentId)),
    )
    .all()
    .map((human) => human.user ?? human.person ?? "");
  if (humans.some((human) => names.some((name) => sameFullName(human, name))))
    ensureMemberCards(actor);
}
