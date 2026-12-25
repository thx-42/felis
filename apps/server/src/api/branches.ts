import {
  forkMessageSchema,
  newThreadSchema,
  threadTitleSchema,
} from "@felis/shared";
import { Hono } from "hono";
import {
  deleteMessage,
  deleteThread,
  forkMessage,
  keepAlive,
  newThread,
  renameThread,
  temporaryThread,
} from "../chat/branch.ts";
import {
  redoReply,
  rememberMessage,
  taskFromMessage,
} from "../chat/message-keep.ts";
import type { Database } from "../db/database.ts";
import { threadContext } from "../runs/prompt.ts";
import type { RunService } from "../runs/service.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** A message's menu (fork, delete) and a thread's own (D-056). */
export function branchRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .post("/threads/:id/new", jsonBody(newThreadSchema), (context) => {
      const { userId } = context.var;
      const { title } = context.req.valid("json");
      const created = newThread(db, userId, context.req.param("id"), title);
      runs.signals.notify(threadContext(db, created.id).workspace.id);
      return context.json(created, 201);
    })
    .post("/threads/:id/temporary", (context) => {
      const { userId } = context.var;
      const created = temporaryThread(db, userId, context.req.param("id"));
      runs.signals.notify(threadContext(db, created.id).workspace.id);
      return context.json(created, 201);
    })
    .post("/threads/:id/alive", (context) => {
      keepAlive(db, context.var.userId, context.req.param("id"));
      return context.body(null, 204);
    })
    .post("/messages/:id/fork", jsonBody(forkMessageSchema), (context) => {
      const forked = forkMessage(db, runs, {
        userId: context.var.userId,
        messageId: context.req.param("id"),
        bodyMd: context.req.valid("json").bodyMd,
      });
      return context.json(forked, 201);
    })
    .post("/messages/:id/redo", (context) =>
      context.json(
        redoReply(db, runs, context.var.userId, context.req.param("id")),
        201,
      ),
    )
    .post("/messages/:id/task", (context) =>
      context.json(
        taskFromMessage(db, context.var.userId, context.req.param("id")),
        201,
      ),
    )
    .post("/messages/:id/remember", (context) => {
      const id = context.req.param("id");
      const row = rememberMessage(db, context.var.userId, id);
      return context.json({ id: row.id }, 201);
    })
    .delete("/messages/:id", async (context) => {
      const id = context.req.param("id");
      await deleteMessage(db, runs, context.var.userId, id);
      return context.body(null, 204);
    })
    .patch("/threads/:id", jsonBody(threadTitleSchema), (context) => {
      renameThread(db, runs, {
        userId: context.var.userId,
        threadId: context.req.param("id"),
        title: context.req.valid("json").title,
      });
      return context.body(null, 204);
    })
    .delete("/threads/:id", async (context) => {
      const id = context.req.param("id");
      await deleteThread(db, runs, context.var.userId, id);
      return context.body(null, 204);
    });
}
