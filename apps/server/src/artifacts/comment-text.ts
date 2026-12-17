import {
  type ArtifactSummary,
  boardPage,
  canvasSchema,
  type Locale,
} from "@felis/shared";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { readFiles } from "./artifact-store.ts";
import { countGroup, describeElement, groupOf } from "./design-dom.ts";

export type CommentTarget = {
  board: string;
  boardTitle: string;
  text: string;
  x?: number | undefined;
  y?: number | undefined;
  element?: { id: number; scope: "all" | "one" } | undefined;
  /** The page open in the editor, where new boards go (D-271). */
  page?: string | undefined;
};

/**
 * Where the agent draws, said after the human's words: the page open, by its
 * name in canvas.json, and whether it is still empty. Nothing for a design
 * without that page.
 */
function pageNote(
  db: Database,
  found: ArtifactSummary,
  locale: Locale,
  id: string | undefined,
): string {
  if (id === undefined) return "";
  const files = readFiles(db, found.id, found.version);
  const index = files.find((file) => file.path === "canvas.json")?.content;
  const canvas = canvasSchema.safeParse(JSON.parse(index ?? "null"));
  if (!canvas.success) return "";
  const page = canvas.data.pages?.find((each) => each.id === id);
  if (page === undefined) return "";
  const empty = !canvas.data.boards.some(
    (board) => boardPage(canvas.data, board) === id,
  );
  const key = empty
    ? "artifacts:chat.commentOnEmptyPage"
    : "artifacts:chat.commentOnPage";
  return `\n\n${translate(locale, key, { page: page.name, id })}`;
}

/**
 * What the agent reads of a comment (D-126): the whole board, a point, one
 * element as its source shows it, or every element of its style group.
 */
export function commentText(
  db: Database,
  found: ArtifactSummary,
  locale: Locale,
  input: CommentTarget,
): { bodyMd: string; group: string | undefined } {
  const said = targetText(db, found, locale, input);
  const placed = pageNote(db, found, locale, input.page);
  return { ...said, bodyMd: `${said.bodyMd}${placed}` };
}

function targetText(
  db: Database,
  found: ArtifactSummary,
  locale: Locale,
  input: CommentTarget,
): { bodyMd: string; group: string | undefined } {
  const common = {
    board: input.boardTitle,
    title: found.title,
    slug: found.slug,
    version: found.version,
    text: input.text,
  };
  if (input.element === undefined) {
    const key =
      input.x === undefined
        ? "artifacts:chat.commentPlan"
        : "artifacts:chat.comment";
    const bodyMd = translate(locale, key, {
      ...common,
      x: input.x ?? 0,
      y: input.y ?? 0,
    });
    return { bodyMd, group: undefined };
  }
  const files = readFiles(db, found.id, found.version);
  const html = files.find((file) => file.path === input.board)?.content ?? "";
  const element = describeElement(html, input.element.id);
  if (element === undefined) {
    throw new AppError("ARTIFACT_NO_ELEMENT", "artifacts:errors.noElement", {
      params: { id: input.element.id },
    });
  }
  const group = groupOf(html, input.element.id);
  if (group === undefined || input.element.scope === "one") {
    const bodyMd = translate(locale, "artifacts:chat.commentElement", {
      ...common,
      element,
    });
    return { bodyMd, group };
  }
  const pages = files.filter((file) => file.path.endsWith(".html"));
  const count = countGroup(
    pages.map((file) => file.content),
    group,
  );
  const bodyMd = translate(locale, "artifacts:chat.commentGroup", {
    ...common,
    element,
    group,
    count,
  });
  return { bodyMd, group };
}
