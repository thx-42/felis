import {
  cardCommentSchema,
  cardDescriptionSchema,
  cardDueDateSchema,
  cardTitleSchema,
  type Locale,
} from "@felis/shared";
import { z } from "zod";
import { perLocale, translate } from "../i18n/i18n.ts";

function cardId(locale: Locale) {
  return z
    .string()
    .trim()
    .min(1)
    .max(64)
    .describe(translate(locale, "runs:tools.boardCardId"));
}

function column(locale: Locale) {
  return z
    .string()
    .trim()
    .min(1)
    .max(64)
    .describe(translate(locale, "runs:tools.boardColumn"));
}

function board(locale: Locale) {
  return z
    .string()
    .trim()
    .min(1)
    .max(64)
    .describe(translate(locale, "runs:tools.boardBoard"));
}

function members(locale: Locale) {
  return z
    .array(z.string().trim().min(1).max(64))
    .max(20)
    .describe(translate(locale, "runs:tools.boardMembers"));
}

function groups(locale: Locale) {
  return z
    .array(z.string().trim().min(1).max(64))
    .max(20)
    .describe(translate(locale, "runs:tools.boardGroups"));
}

function dueDate(locale: Locale) {
  return cardDueDateSchema
    .optional()
    .describe(translate(locale, "runs:tools.boardDueDate"));
}

function dueDateUpdate(locale: Locale) {
  return cardDueDateSchema
    .nullable()
    .optional()
    .describe(translate(locale, "runs:tools.boardDueDateUpdate"));
}

export function listBoardInput(locale: Locale) {
  return z.object({
    archived: z
      .boolean()
      .optional()
      .describe(translate(locale, "runs:tools.boardArchived")),
    board: board(locale).optional(),
  });
}

export function readCardInput(locale: Locale) {
  return z.object({ id: cardId(locale) });
}

export function createCardInput(locale: Locale) {
  return z.object({
    board: board(locale).optional(),
    column: column(locale),
    title: cardTitleSchema.describe(translate(locale, "runs:tools.boardTitle")),
    description: cardDescriptionSchema
      .optional()
      .describe(translate(locale, "runs:tools.boardDescription")),
    dueDate: dueDate(locale),
    members: members(locale).optional(),
    groups: groups(locale).optional(),
  });
}

export function updateCardInput(locale: Locale) {
  return z.object({
    id: cardId(locale),
    title: cardTitleSchema
      .optional()
      .describe(translate(locale, "runs:tools.boardTitle")),
    description: cardDescriptionSchema
      .optional()
      .describe(translate(locale, "runs:tools.boardDescription")),
    dueDate: dueDateUpdate(locale),
    column: column(locale).optional(),
    position: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(translate(locale, "runs:tools.boardPosition")),
    members: members(locale).optional(),
    groups: groups(locale).optional(),
    archived: z
      .boolean()
      .optional()
      .describe(translate(locale, "runs:tools.boardArchive")),
  });
}

export function commentCardInput(locale: Locale) {
  return z.object({
    id: cardId(locale),
    body: cardCommentSchema.describe(translate(locale, "runs:tools.boardBody")),
  });
}

export function deleteCardInput(locale: Locale) {
  return z.object({ id: cardId(locale) });
}

function buildSpecs(locale: Locale) {
  return {
    list_board: {
      description: translate(locale, "runs:tools.listBoard"),
      inputSchema: listBoardInput(locale),
    },
    read_card: {
      description: translate(locale, "runs:tools.readCard"),
      inputSchema: readCardInput(locale),
    },
    create_card: {
      description: translate(locale, "runs:tools.createCard"),
      inputSchema: createCardInput(locale),
    },
    update_card: {
      description: translate(locale, "runs:tools.updateCard"),
      inputSchema: updateCardInput(locale),
    },
    comment_card: {
      description: translate(locale, "runs:tools.commentCard"),
      inputSchema: commentCardInput(locale),
    },
    delete_card: {
      description: translate(locale, "runs:tools.deleteCard"),
      inputSchema: deleteCardInput(locale),
    },
  };
}

const specs = perLocale(buildSpecs);

export function boardToolSpecs(
  locale: Locale,
): Record<string, { description: string; inputSchema: z.ZodType }> {
  return specs[locale];
}
