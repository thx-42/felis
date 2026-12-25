import type { CardAssignee, CreateCard, UpdateCard } from "@felis/shared";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { boardCard, cardActivity, cardAssignee } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireColumn } from "./board-columns.ts";
import { lastPosition, restoredPosition } from "./board-positions.ts";
import { findCard, requireCardAssignee, toCardAssignee } from "./board-read.ts";

type ActivityKind = (typeof cardActivity.$inferInsert)["kind"];

const keyOf = (assignee: CardAssignee): string =>
  assignee.kind === "member"
    ? `member:${assignee.memberId}`
    : `group:${assignee.groupId}`;

/** Validates every assignee and drops duplicates, keeping the first. */
function normalizeAssignees(
  db: Database,
  workspaceId: string,
  list: CardAssignee[],
): CardAssignee[] {
  const seen = new Set<string>();
  const kept: CardAssignee[] = [];
  for (const assignee of list) {
    const key = keyOf(assignee);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(requireCardAssignee(db, workspaceId, assignee));
  }
  return kept;
}

function addActivity(
  db: Database,
  cardId: string,
  by: string,
  kind: ActivityKind,
  more?: { bodyMd?: string; data?: Record<string, unknown> },
): void {
  db.insert(cardActivity)
    .values({
      id: newId(),
      cardId,
      memberId: by,
      kind,
      bodyMd: more?.bodyMd ?? null,
      data: more?.data ?? null,
      createdAt: new Date(),
    })
    .run();
}

function attach(db: Database, cardId: string, assignee: CardAssignee): void {
  db.insert(cardAssignee)
    .values({
      id: newId(),
      cardId,
      memberId: assignee.kind === "member" ? assignee.memberId : null,
      groupId: assignee.kind === "group" ? assignee.groupId : null,
    })
    .run();
}

function touch(db: Database, cardId: string): void {
  db.update(boardCard)
    .set({ updatedAt: new Date() })
    .where(eq(boardCard.id, cardId))
    .run();
}

export function createCard(
  db: Database,
  workspaceId: string,
  by: string,
  input: CreateCard,
): { id: string; added: CardAssignee[] } {
  const column = requireColumn(db, workspaceId, input.columnId);
  const added =
    input.assignees === undefined
      ? []
      : normalizeAssignees(db, workspaceId, input.assignees);
  const id = newId();
  db.transaction(() => {
    const now = new Date();
    db.insert(boardCard)
      .values({
        id,
        workspaceId,
        columnId: column.id,
        title: input.title,
        descriptionMd: input.description ?? "",
        dueDate: input.dueDate ?? null,
        position: generateKeyBetween(lastPosition(db, column.id), null),
        createdByMemberId: by,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    addActivity(db, id, by, "created");
    for (const assignee of added) {
      attach(db, id, assignee);
      addActivity(db, id, by, "assigned", { data: { assignee } });
    }
  });
  return { id, added };
}

/** Replaces the list, one activity per appeared or disappeared assignee. */
function replaceAssignees(
  db: Database,
  workspaceId: string,
  cardId: string,
  by: string,
  list: CardAssignee[],
): CardAssignee[] {
  const wanted = normalizeAssignees(db, workspaceId, list);
  const current = db
    .select()
    .from(cardAssignee)
    .where(eq(cardAssignee.cardId, cardId))
    .orderBy(asc(cardAssignee.id))
    .all();
  const currentByKey = new Map(
    current.map((row) => [keyOf(toCardAssignee(row)), row] as const),
  );
  const wantedKeys = new Set(wanted.map(keyOf));
  const added = wanted.filter((assignee) => !currentByKey.has(keyOf(assignee)));
  const removed = current.filter(
    (row) => !wantedKeys.has(keyOf(toCardAssignee(row))),
  );
  for (const row of removed) {
    db.delete(cardAssignee).where(eq(cardAssignee.id, row.id)).run();
    addActivity(db, cardId, by, "unassigned", {
      data: { assignee: toCardAssignee(row) },
    });
  }
  for (const assignee of added) {
    attach(db, cardId, assignee);
    addActivity(db, cardId, by, "assigned", { data: { assignee } });
  }
  if (added.length > 0 || removed.length > 0) touch(db, cardId);
  return added;
}

function moveCard(
  db: Database,
  workspaceId: string,
  card: typeof boardCard.$inferSelect,
  move: { columnId: string; index: number },
  by: string,
): void {
  const from = requireColumn(db, workspaceId, card.columnId);
  const target = requireColumn(db, workspaceId, move.columnId);
  if (from.boardId !== target.boardId) {
    throw new AppError("INVALID_REQUEST", "api:errors.boardOtherBoard");
  }
  const others = db
    .select()
    .from(boardCard)
    .where(
      and(
        eq(boardCard.columnId, target.id),
        isNull(boardCard.archivedAt),
        ne(boardCard.id, card.id),
      ),
    )
    .orderBy(asc(boardCard.position), asc(boardCard.id))
    .all();
  const at = Math.min(move.index, others.length);
  const position = generateKeyBetween(
    others[at - 1]?.position ?? null,
    others[at]?.position ?? null,
  );
  db.update(boardCard)
    .set({
      columnId: target.id,
      position,
      updatedAt: new Date(),
    })
    .where(eq(boardCard.id, card.id))
    .run();
  if (card.columnId !== target.id) {
    addActivity(db, card.id, by, "moved", {
      data: { from: from.name, to: target.name },
    });
  }
}

function setArchived(
  db: Database,
  card: typeof boardCard.$inferSelect,
  archived: boolean,
  by: string,
): void {
  if ((card.archivedAt !== null) === archived) return;
  db.update(boardCard)
    .set({
      archivedAt: archived ? new Date() : null,
      updatedAt: new Date(),
      ...(archived ? {} : { position: restoredPosition(db, card) }),
    })
    .where(eq(boardCard.id, card.id))
    .run();
  addActivity(db, card.id, by, archived ? "archived" : "restored");
}

export function updateCard(
  db: Database,
  workspaceId: string,
  by: string,
  cardId: string,
  input: UpdateCard,
): { added: CardAssignee[] } {
  const card = findCard(db, workspaceId, cardId);
  return db.transaction(() => {
    const added =
      input.assignees === undefined
        ? []
        : replaceAssignees(db, workspaceId, cardId, by, input.assignees);
    if (input.move !== undefined) {
      moveCard(db, workspaceId, card, input.move, by);
    }
    if (input.archived !== undefined) {
      // Read again: a move just above changed its column.
      const moved = findCard(db, workspaceId, cardId);
      setArchived(db, moved, input.archived, by);
    }
    if (
      input.title !== undefined ||
      input.description !== undefined ||
      input.dueDate !== undefined
    ) {
      db.update(boardCard)
        .set({
          ...(input.title !== undefined && { title: input.title }),
          ...(input.description !== undefined && {
            descriptionMd: input.description,
          }),
          ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
          updatedAt: new Date(),
        })
        .where(eq(boardCard.id, cardId))
        .run();
    }
    return { added };
  });
}

export function addComment(
  db: Database,
  workspaceId: string,
  by: string,
  cardId: string,
  body: string,
): void {
  findCard(db, workspaceId, cardId);
  db.transaction(() => {
    addActivity(db, cardId, by, "comment", { bodyMd: body });
    touch(db, cardId);
  });
}

export function deleteCard(
  db: Database,
  workspaceId: string,
  cardId: string,
): void {
  findCard(db, workspaceId, cardId);
  db.delete(boardCard).where(eq(boardCard.id, cardId)).run();
}
