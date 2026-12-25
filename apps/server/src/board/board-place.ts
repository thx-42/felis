import { and, eq, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { isOwnPrivateThread } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { agent, board, boardCard, member, workspace } from "../db/schema.ts";
import { boardsOf } from "./board-boards.ts";
import { readBoard } from "./board-read.ts";

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};

export type Place = { workspaceId: string; agentMemberId: string };

/** At most this many of its own cards are named per board. */
const ownCardsShown = 20;

const human = alias(member, "human");

/**
 * The other workspaces whose boards the agent reaches: only from the private
 * conversation of a personal agent with its owner, and only where both sit.
 * Anywhere else, someone could read a workspace they are not in (D-421).
 */
function otherPlaces(where: Where) {
  const { db, threadId } = where;
  if (!threadId || !isOwnPrivateThread(db, threadId)) return [];
  const own = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, where.agentMemberId))
    .get();
  if (!own?.agentId) return [];
  return db
    .select({
      workspaceId: member.workspaceId,
      agentMemberId: member.id,
      name: workspace.name,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .innerJoin(
      human,
      and(
        eq(human.workspaceId, member.workspaceId),
        eq(human.userId, agent.ownerUserId),
      ),
    )
    .where(
      and(
        eq(member.agentId, own.agentId),
        ne(member.workspaceId, where.workspaceId),
      ),
    )
    .orderBy(workspace.id)
    .all();
}

const textOf = (input: unknown, key: "id" | "board"): string | undefined => {
  if (typeof input !== "object" || input === null) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : undefined;
};

/** The workspace a call is about: that of the card or of the board it names. */
export function placeOfCall(where: Where, input: unknown): Place {
  const here = {
    workspaceId: where.workspaceId,
    agentMemberId: where.agentMemberId,
  };
  const cardId = textOf(input, "id");
  const ref = cardId ?? textOf(input, "board");
  if (ref === undefined) return here;
  const others = otherPlaces(where);
  if (others.length === 0) return here;
  const table = cardId === undefined ? board : boardCard;
  const found = where.db
    .select({ workspaceId: table.workspaceId })
    .from(table)
    .where(eq(table.id, ref))
    .get();
  const target = found
    ? others.find((place) => place.workspaceId === found.workspaceId)
    : undefined;
  if (!target) return here;
  return {
    workspaceId: target.workspaceId,
    agentMemberId: target.agentMemberId,
  };
}

/** The boards of its other workspaces, with the cards it was given there. */
export function boardsElsewhere(where: Where, archived: boolean) {
  return otherPlaces(where).map((place) => ({
    workspace: place.name,
    boards: boardsOf(where.db, place.workspaceId).map(({ id, name }) => {
      const read = readBoard(where.db, place.workspaceId, id, archived);
      const columns = new Map(read.columns.map((one) => [one.id, one.name]));
      return {
        id,
        name,
        cards: read.cards.length,
        assignedToYou: read.cards
          .filter((card) =>
            card.assignees.some(
              (one) =>
                one.kind === "member" && one.memberId === place.agentMemberId,
            ),
          )
          .slice(0, ownCardsShown)
          .map((card) => ({
            id: card.id,
            title: card.title,
            column: columns.get(card.columnId) ?? "",
          })),
      };
    }),
  }));
}
