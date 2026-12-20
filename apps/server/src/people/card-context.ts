import type { Locale } from "@felis/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { requesterMemberOf } from "../activity/record.ts";
import { allowedIn } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { card, member, user } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { maySeeCard, viewerOf } from "./card-access.ts";
import { memberAudience, nameFor } from "./card-names.ts";

type Job = {
  runId: string;
  threadId: string;
  workspaceId: string;
};

/**
 * The human members of the conversation, and how the agent calls each here,
 * for the requester it works for this run. Dynamic context, not the prompt.
 */
export function peopleNote(db: Database, job: Job, locale: Locale): string {
  const humans = db
    .select({
      id: member.id,
      userName: user.name,
      personName: member.displayName,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.workspaceId, job.workspaceId), isNull(member.agentId)))
    .orderBy(asc(member.id))
    .all();
  const presentIds = new Set(
    allowedIn(
      db,
      job.threadId,
      humans.map((one) => one.id),
    ),
  );
  const present = humans.filter((one) => presentIds.has(one.id));
  if (present.length === 0) return "";
  const requesterId = requesterMemberOf(db, job.runId, job.workspaceId);
  const audience =
    requesterId === null ? "external" : memberAudience(db, requesterId);
  const viewer =
    requesterId === null ? "all" : viewerOf(db, job.workspaceId, requesterId);
  const cards = db
    .select()
    .from(card)
    .where(
      and(
        eq(card.workspaceId, job.workspaceId),
        eq(card.kind, "member"),
        inArray(
          card.memberId,
          present.map((one) => one.id),
        ),
      ),
    )
    .all();
  const cardOf = new Map<string, string>(
    cards.flatMap((one) =>
      one.memberId && maySeeCard(viewer, one)
        ? ([[one.memberId, one.id]] as const)
        : [],
    ),
  );
  const lines = present.map((one) => {
    const person = one.userName ?? one.personName ?? one.id;
    const cardId = cardOf.get(one.id);
    const call = cardId ? nameFor(db, cardId, audience) : person;
    return translate(locale, "runs:model.people.personHere", {
      person,
      call,
    });
  });
  return translate(locale, "runs:model.people.peopleHere", {
    people: lines.join("\n"),
  });
}
