import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { board, boardCard, boardColumn } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { readCard } from "./board-read.ts";
import { activityOf, assigneeLabel } from "./board-tool-people.ts";

/** The last comments and events an agent reads with a named card. */
const activityMax = 20;

/** A human names only cards of the conversation's workspace (D-133). */
export function checkCards(
  db: Database,
  author: { workspaceId: string },
  ids: string[],
): void {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return;
  const found = db
    .select({ id: boardCard.id })
    .from(boardCard)
    .where(
      and(
        inArray(boardCard.id, wanted),
        eq(boardCard.workspaceId, author.workspaceId),
      ),
    )
    .all();
  if (found.length !== wanted.length) {
    throw new AppError("MENTION_INVALID", "chat:errors.cardMentionInvalid");
  }
}

/** Where the card sits: its board and column, by name. */
function placeOf(db: Database, columnId: string) {
  return db
    .select({ board: board.name, column: boardColumn.name })
    .from(boardColumn)
    .innerJoin(board, eq(board.id, boardColumn.boardId))
    .where(eq(boardColumn.id, columnId))
    .get();
}

/** What the # cards of a message give the agent to read, as read_card would. */
export function cardsText(
  where: { db: Database; workspaceId: string },
  ids: string[],
): string[] {
  const { db, workspaceId } = where;
  const locale = workspaceLocale(db, workspaceId);
  return ids.map((id) => {
    let card: ReturnType<typeof readCard>;
    try {
      card = readCard(db, workspaceId, id);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return translate(locale, "runs:model.board.mentionMissing");
    }
    const place = placeOf(db, card.columnId);
    const head = translate(locale, "runs:model.board.mention", {
      title: card.title,
      id: card.id,
      board: place?.board ?? "",
      column: place?.column ?? "",
    });
    const body = {
      archived: card.archived,
      dueDate: card.dueDate ?? null,
      assignees: card.assignees.map((one) => assigneeLabel(db, one)),
      description: card.description,
      activity: card.activity
        .slice(-activityMax)
        .map((entry) => activityOf(db, locale, entry)),
    };
    return `${head}\n${JSON.stringify(body, null, 1)}`;
  });
}
