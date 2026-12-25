import { z } from "zod";
import { goalSummarySchema } from "./goal-state.ts";

/** A workspace's task board, as Trello's: columns of cards (D-132). */

export const boardNameSchema = z.string().trim().min(1).max(60);
export const columnNameSchema = z.string().trim().min(1).max(40);
/** Read by agents: what a card in this column means. */
export const columnDescriptionSchema = z.string().trim().max(500);
export const cardTitleSchema = z.string().trim().min(1).max(200);
export const cardDescriptionSchema = z.string().max(20000);
export const cardCommentSchema = z.string().trim().min(1).max(10000);
/** A card's due date, as a calendar day: YYYY-MM-DD. */
export const cardDueDateSchema = z.iso.date();

/** A card is given to a member (human or agent), or to a group: its chief shares it out. */
export const cardAssigneeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("member"), memberId: z.string().min(1) }),
  z.strictObject({ kind: z.literal("group"), groupId: z.string().min(1) }),
]);

export const boardColumnSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
});

/** The ticked and total items of the Markdown checklist in a description. */
export const checklistCountSchema = z.object({
  done: z.number().int(),
  total: z.number().int(),
});

/** A session of a project working for a card (D-179). */
export const cardSessionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  title: z.string(),
  state: z.enum(["active", "merged", "closed"]),
  branch: z.string().nullable(),
});

export const boardCardSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  columnId: z.string(),
  title: z.string(),
  description: z.string(),
  /** Its calendar day, or null when it has none. */
  dueDate: cardDueDateSchema.nullable().optional(),
  assignees: z.array(cardAssigneeSchema),
  checklist: checklistCountSchema,
  comments: z.number().int(),
  /** The sessions opened from it, newest first; none for most cards. */
  sessions: z.array(cardSessionSchema),
  /** What its agents are after, when someone made it a goal (D-232). */
  goal: goalSummarySchema.nullable(),
  archived: z.boolean(),
  createdByMemberId: z.string(),
  updatedAt: z.iso.datetime(),
});

/** A workspace has one board by default, more for several projects. */
export const boardSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const boardsSchema = z.object({ boards: z.array(boardSummarySchema) });

/** Columns in order; cards in order within their column. */
export const boardSchema = z.object({
  id: z.string(),
  name: z.string(),
  columns: z.array(boardColumnSchema),
  cards: z.array(boardCardSchema),
});

const activityBase = {
  id: z.string(),
  memberId: z.string(),
  at: z.iso.datetime(),
};

/** What happened to a card, with the column names of that moment. */
export const cardActivitySchema = z.discriminatedUnion("kind", [
  z.object({ ...activityBase, kind: z.literal("comment"), body: z.string() }),
  z.object({ ...activityBase, kind: z.literal("created") }),
  z.object({
    ...activityBase,
    kind: z.literal("moved"),
    from: z.string(),
    to: z.string(),
  }),
  z.object({
    ...activityBase,
    kind: z.enum(["assigned", "unassigned"]),
    assignee: cardAssigneeSchema,
  }),
  z.object({ ...activityBase, kind: z.enum(["archived", "restored"]) }),
]);

export const cardDetailSchema = boardCardSchema.extend({
  activity: z.array(cardActivitySchema),
});

export const createBoardSchema = z.strictObject({ name: boardNameSchema });

export const updateBoardSchema = z.strictObject({
  name: boardNameSchema.optional(),
  /** Its new place among the boards, counted from 0. */
  index: z.number().int().min(0).optional(),
});

/** Every card not archived, for the # menu of the chat and its links. */
export const cardIndexSchema = z.object({
  cards: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      boardId: z.string(),
      boardName: z.string(),
      columnName: z.string(),
    }),
  ),
});

export const createColumnSchema = z.strictObject({
  name: columnNameSchema,
  description: columnDescriptionSchema,
});

export const updateColumnSchema = z.strictObject({
  name: columnNameSchema.optional(),
  description: columnDescriptionSchema.optional(),
  /** Its new place among the columns, counted from 0. */
  index: z.number().int().min(0).optional(),
});

/** A column with cards hands them, archived ones too, to another column. */
export const deleteColumnSchema = z.strictObject({
  moveCardsTo: z.string().min(1).optional(),
});

export const createCardSchema = z.strictObject({
  columnId: z.string().min(1),
  title: cardTitleSchema,
  description: cardDescriptionSchema.optional(),
  dueDate: cardDueDateSchema.optional(),
  assignees: z.array(cardAssigneeSchema).max(20).optional(),
});

export const updateCardSchema = z.strictObject({
  title: cardTitleSchema.optional(),
  description: cardDescriptionSchema.optional(),
  /** Its due day; null clears it. */
  dueDate: cardDueDateSchema.nullable().optional(),
  /** Replaces the whole list. */
  assignees: z.array(cardAssigneeSchema).max(20).optional(),
  /** A column and a place in it among the cards not archived, from 0. */
  move: z
    .strictObject({
      columnId: z.string().min(1),
      index: z.number().int().min(0),
    })
    .optional(),
  archived: z.boolean().optional(),
});

export const addCommentSchema = z.strictObject({ body: cardCommentSchema });

export const boardQuerySchema = z.object({
  /** "1" lists the archived cards instead of the others. */
  archived: z.enum(["0", "1"]).optional(),
});

export type BoardSummary = z.infer<typeof boardSummarySchema>;
export type CreateBoard = z.infer<typeof createBoardSchema>;
export type UpdateBoard = z.infer<typeof updateBoardSchema>;
export type CardIndex = z.infer<typeof cardIndexSchema>;
export type CardAssignee = z.infer<typeof cardAssigneeSchema>;
export type BoardColumn = z.infer<typeof boardColumnSchema>;
export type BoardCard = z.infer<typeof boardCardSchema>;
export type Board = z.infer<typeof boardSchema>;
export type CardActivity = z.infer<typeof cardActivitySchema>;
export type CardDetail = z.infer<typeof cardDetailSchema>;
export type CreateColumn = z.infer<typeof createColumnSchema>;
export type UpdateColumn = z.infer<typeof updateColumnSchema>;
export type DeleteColumn = z.infer<typeof deleteColumnSchema>;
export type CreateCard = z.infer<typeof createCardSchema>;
export type CardSession = z.infer<typeof cardSessionSchema>;
export type UpdateCard = z.infer<typeof updateCardSchema>;
export type AddComment = z.infer<typeof addCommentSchema>;

/** Counts `- [ ]` and `- [x]` items, as GitHub's task lists. */
export function checklistCount(markdown: string) {
  const items = markdown.match(/^\s*[-*+] \[[ xX]\]/gm) ?? [];
  const done = items.filter((item) => /\[[xX]\]$/.test(item)).length;
  return { done, total: items.length };
}

/** Ticks or unticks the n-th checklist item of a description, counted from 0. */
export function toggleChecklistItem(markdown: string, n: number): string {
  let seen = -1;
  return markdown.replace(/^(\s*[-*+] \[)([ xX])\]/gm, (whole, head, mark) => {
    seen += 1;
    if (seen !== n) return whole;
    return `${head}${mark === " " ? "x" : " "}]`;
  });
}
