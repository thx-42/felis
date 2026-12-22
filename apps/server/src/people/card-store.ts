import {
  type createPersonCardSchema,
  personCardListSchema,
  type updatePersonCardSchema,
  type z,
} from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { card, circle, member, user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { removeCardFromDocuments } from "../library/document-people.ts";
import { type CardViewer, isPeopleAdmin, maySeeCard } from "./card-access.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import { requirePeopleAdmin } from "./card-policy.ts";
import {
  type CardRow,
  type CircleRow as CircleRowType,
  cardInWorkspace,
  toCircle,
  toSummary,
} from "./card-rows.ts";

type CircleRow = CircleRowType;
type CreatePersonCard = z.infer<typeof createPersonCardSchema>;
type UpdatePersonCard = z.infer<typeof updatePersonCardSchema>;
type PersonCardList = z.infer<typeof personCardListSchema>;

function resolveCircle(
  db: Database,
  workspaceId: string,
  circleId: string,
): CircleRow {
  const row = db
    .select()
    .from(circle)
    .where(and(eq(circle.id, circleId), eq(circle.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.cardCircleUnknown");
  return row;
}

/** The workspace's first circle, creating « Autres » when there is none. */
export function ensureDefaultCircle(actor: CardActor): CircleRow {
  const found = actor.db
    .select()
    .from(circle)
    .where(eq(circle.workspaceId, actor.workspaceId))
    .orderBy(asc(circle.position), asc(circle.id))
    .get();
  if (found) return found;
  const locale = workspaceLocale(actor.db, actor.workspaceId);
  return writeCircle(actor, translate(locale, "api:people.defaultCircle"), 0);
}

export function listCircles(db: Database, workspaceId: string): CircleRow[] {
  return db
    .select()
    .from(circle)
    .where(eq(circle.workspaceId, workspaceId))
    .orderBy(asc(circle.position), asc(circle.id))
    .all();
}

export function createCircle(actor: CardActor, name: string): CircleRow {
  requirePeopleAdmin(actor.db, actor.workspaceId, actor.memberId);
  return insertCircle(actor, name);
}

export function insertCircle(actor: CardActor, name: string): CircleRow {
  ensureDefaultCircle(actor);
  const existing = listCircles(actor.db, actor.workspaceId);
  const position =
    existing.reduce((max, one) => Math.max(max, one.position), -1) + 1;
  return writeCircle(actor, name, position);
}

function writeCircle(actor: CardActor, name: string, position: number) {
  const row: CircleRow = {
    id: newId(),
    workspaceId: actor.workspaceId,
    name,
    position,
    createdByMemberId: actor.memberId,
    createdAt: new Date(),
  };
  actor.db.insert(circle).values(row).run();
  logCardChange(actor, {
    objectType: "circle",
    objectId: row.id,
    summaryKey: "circleCreated",
    summaryParams: { name: row.name },
    after: { name: row.name },
  });
  return row;
}

export function renameCircle(
  actor: CardActor,
  circleId: string,
  name: string,
): CircleRow {
  requirePeopleAdmin(actor.db, actor.workspaceId, actor.memberId);
  const row = resolveCircle(actor.db, actor.workspaceId, circleId);
  if (row.name === name) return row;
  actor.db.update(circle).set({ name }).where(eq(circle.id, row.id)).run();
  logCardChange(actor, {
    objectType: "circle",
    objectId: row.id,
    summaryKey: "circleRenamed",
    summaryParams: { from: row.name, name },
    before: { name: row.name },
    after: { name },
  });
  return { ...row, name };
}

type HumanMember = {
  id: string;
  userName: string | null;
  personName: string | null;
  userHandle: string | null;
};

/** A card for every human member of the workspace, created on first need. */
export function ensureMemberCards(actor: CardActor): void {
  const { db, workspaceId } = actor;
  const existing = new Set(
    db
      .select({ memberId: card.memberId })
      .from(card)
      .where(and(eq(card.workspaceId, workspaceId), eq(card.kind, "member")))
      .all()
      .flatMap((row) => (row.memberId ? [row.memberId] : [])),
  );
  const humans: HumanMember[] = db
    .select({
      id: member.id,
      userName: user.name,
      personName: member.displayName,
      userHandle: user.handle,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.workspaceId, workspaceId), isNull(member.agentId)))
    .orderBy(asc(member.id))
    .all();
  const missing = humans.filter((human) => !existing.has(human.id));
  if (missing.length === 0) return;
  const defaultCircle = ensureDefaultCircle(actor);
  const now = new Date();
  for (const human of missing) {
    const name =
      human.userName ?? human.personName ?? human.userHandle ?? human.id;
    const id = newId();
    db.insert(card)
      .values({
        id,
        workspaceId,
        kind: "member",
        memberId: human.id,
        circleId: defaultCircle.id,
        name,
        status: "confirmed",
        ownerMemberId: null,
        originDocPath: null,
        createdByMemberId: null,
        createdAt: now,
      })
      .run();
    logCardChange(actor, {
      objectId: id,
      summaryKey: "cardCreated",
      summaryParams: { name },
      after: { name, kind: "member" },
    });
  }
}

/** The workspace's circles and every card the viewer may see (D-299). */
export function listCards(
  actor: CardActor,
  viewer: CardViewer,
): PersonCardList {
  ensureMemberCards(actor);
  const circles = listCircles(actor.db, actor.workspaceId);
  const visible = actor.db
    .select()
    .from(card)
    .where(eq(card.workspaceId, actor.workspaceId))
    .orderBy(asc(card.createdAt), asc(card.id))
    .all()
    .filter((row) => maySeeCard(viewer, row));
  return personCardListSchema.parse({
    circles: circles
      .filter(
        (c) =>
          viewer === "all" ||
          c.position === 0 ||
          visible.some((row) => row.circleId === c.id),
      )
      .map(toCircle),
    cards: visible.map(toSummary),
  });
}

export function createEntity(
  actor: CardActor,
  input: CreatePersonCard,
): CardRow {
  const { db, workspaceId } = actor;
  let targetCircle: CircleRow;
  if (input.circleId !== undefined) {
    requirePeopleAdmin(db, workspaceId, actor.memberId);
    targetCircle = resolveCircle(db, workspaceId, input.circleId);
  } else {
    targetCircle = ensureDefaultCircle(actor);
  }
  const admin = isPeopleAdmin(db, workspaceId, actor.memberId);
  const row: CardRow = {
    id: newId(),
    workspaceId,
    kind: input.kind,
    memberId: null,
    circleId: targetCircle.id,
    name: input.name,
    status: "confirmed",
    ownerMemberId: admin ? null : actor.memberId,
    originDocPath: null,
    createdByMemberId: actor.memberId,
    createdAt: new Date(),
  };
  db.insert(card).values(row).run();
  logCardChange(actor, {
    objectId: row.id,
    summaryKey: "cardCreated",
    summaryParams: { name: row.name },
    after: { name: row.name, kind: row.kind, circleId: row.circleId },
  });
  return row;
}

export function updateCard(
  actor: CardActor,
  row: CardRow,
  input: UpdatePersonCard,
): CardRow {
  const { db, workspaceId } = actor;
  const changes: Partial<Pick<CardRow, "name" | "circleId" | "status">> = {};
  if (input.circleId !== undefined) {
    requirePeopleAdmin(db, workspaceId, actor.memberId);
    changes.circleId = resolveCircle(db, workspaceId, input.circleId).id;
  }
  if (input.name !== undefined) changes.name = input.name;
  if (input.status !== undefined) changes.status = input.status;
  if (Object.keys(changes).length === 0) return row;
  db.update(card).set(changes).where(eq(card.id, row.id)).run();
  const updated = cardInWorkspace(db, workspaceId, row.id);
  logCardChange(actor, {
    objectId: row.id,
    summaryKey: "cardUpdated",
    summaryParams: { name: updated.name },
    before: { name: row.name, circleId: row.circleId, status: row.status },
    after: {
      name: updated.name,
      circleId: updated.circleId,
      status: updated.status,
    },
  });
  return updated;
}

/** Only an entity goes; a member's card follows its member. */
export async function deleteEntity(
  actor: CardActor,
  row: CardRow,
): Promise<void> {
  requirePeopleAdmin(actor.db, actor.workspaceId, actor.memberId);
  if (row.kind === "member" || row.memberId !== null) {
    throw new AppError("FORBIDDEN", "api:errors.cardMemberNotDeletable");
  }
  actor.db.delete(card).where(eq(card.id, row.id)).run();
  logCardChange(actor, {
    objectId: row.id,
    summaryKey: "cardDeleted",
    summaryParams: { name: row.name },
    before: { name: row.name, kind: row.kind },
  });
  if (actor.dataDir !== undefined) {
    await removeCardFromDocuments(
      { db: actor.db, dataDir: actor.dataDir },
      actor.workspaceId,
      row.id,
    );
  }
}
