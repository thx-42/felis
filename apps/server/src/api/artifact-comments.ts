import {
  type ArtifactSummary,
  artifactPathSchema,
  canvasPageIdSchema,
} from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { reachOf } from "../artifacts/access.ts";
import { getArtifact, listVersions } from "../artifacts/artifact-store.ts";
import { commentText } from "../artifacts/comment-text.ts";
import { artifactConversation } from "../artifacts/conversation.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { artifactComment } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { RunService } from "../runs/service.ts";
import { postHumanMessage } from "./chat.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const commentSchema = z
  .strictObject({
    board: artifactPathSchema,
    boardTitle: z.string().min(1).max(120),
    x: z.number().int().min(0).max(8000).optional(),
    y: z.number().int().min(0).max(8000).optional(),
    element: z
      .strictObject({
        id: z.number().int().min(0),
        scope: z.enum(["all", "one"]),
      })
      .optional(),
    text: z.string().trim().min(1).max(2000),
    page: canvasPageIdSchema.optional(),
  })
  .refine((input) => (input.x === undefined) === (input.y === undefined));

const problemsSchema = z.strictObject({
  version: z.number().int().positive(),
  problems: z.array(z.string().trim().min(1).max(600)).min(1).max(10),
});

/** Who made the artifact, told in its conversation: that wakes it. */
function tellAuthor(
  db: Database,
  runs: RunService,
  found: ArtifactSummary,
  post: { userId: string; bodyMd: string; threadId: string },
) {
  postHumanMessage(db, runs, {
    ...post,
    ...(found.authorMemberId && {
      mentions: {
        members: [found.authorMemberId],
        files: [],
        artifacts: [],
        cards: [],
        skills: [],
      },
    }),
  });
}

/** The artifact's own conversation, where what is said about it goes. */
function conversationOf(
  db: Database,
  found: ArtifactSummary,
  userId: string,
): string {
  const threadId = artifactConversation(db, found, userId);
  if (threadId === null) {
    throw new AppError("NOT_FOUND", "artifacts:errors.noConversation");
  }
  return threadId;
}

function managed(db: Database, id: string, userId: string) {
  const found = getArtifact(db, id);
  if (!found || reachOf(db, found, userId) !== "manage") {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return found;
}

/**
 * Pins on a design's boards (D-123): each is kept, and said in the design's
 * own conversation (D-245), which wakes its agent.
 */
export function artifactCommentRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .get("/artifacts/:id/comments", (context) => {
      const found = managed(db, context.req.param("id"), context.var.userId);
      // Settled by the agent's next version; a human's own retouch is not
      // an answer (D-126).
      const answered = Math.max(
        0,
        ...listVersions(db, found.id)
          .filter((entry) => entry.authorMemberId === found.authorMemberId)
          .map((entry) => entry.number),
      );
      const comments = db
        .select()
        .from(artifactComment)
        .where(eq(artifactComment.artifactId, found.id))
        .orderBy(asc(artifactComment.createdAt))
        .all()
        .map((row) => ({
          ...row,
          createdAt: row.createdAt.getTime(),
          settled: answered > row.version,
        }));
      return context.json({ comments });
    })
    .post("/artifacts/:id/comments", jsonBody(commentSchema), (context) => {
      const userId = context.var.userId;
      const found = managed(db, context.req.param("id"), userId);
      const input = context.req.valid("json");
      const threadId = conversationOf(db, found, userId);
      const id = newId();
      const locale = workspaceLocale(db, found.workspaceId);
      const { bodyMd, group } = commentText(db, found, locale, input);
      db.insert(artifactComment)
        .values({
          id,
          artifactId: found.id,
          version: found.version,
          board: input.board,
          x: input.x ?? null,
          y: input.y ?? null,
          element: input.element?.id ?? null,
          groupName: group ?? null,
          scope: input.element?.scope ?? null,
          text: input.text,
          authorUserId: userId,
          createdAt: new Date(),
        })
        .run();
      tellAuthor(db, runs, found, { userId, bodyMd, threadId });
      return context.json({ id }, 201);
    });
}

/** "Fix it" (D-125): what broke in a human's browser goes to its agent. */
export function artifactProblemRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>().post(
    "/artifacts/:id/problems",
    jsonBody(problemsSchema),
    (context) => {
      const userId = context.var.userId;
      const found = managed(db, context.req.param("id"), userId);
      const { version, problems } = context.req.valid("json");
      const bodyMd = translate(
        workspaceLocale(db, found.workspaceId),
        "artifacts:chat.fix",
        {
          title: found.title,
          slug: found.slug,
          version,
          problems: problems.map((line) => `- ${line}`).join("\n"),
        },
      );
      const threadId = conversationOf(db, found, userId);
      tellAuthor(db, runs, found, { userId, bodyMd, threadId });
      return context.body(null, 204);
    },
  );
}
