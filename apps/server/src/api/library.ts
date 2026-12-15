import {
  libraryGraphSchema,
  librarySearchHitSchema,
  notePathSchema,
  noteSchema,
  noteSummarySchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { searchNotes } from "../library/library-index.ts";
import {
  listNotes,
  noteGraph,
  readNote,
  writeNote,
} from "../library/library-store.ts";
import { renameNote } from "../library/note-rename.ts";
import { trashNote } from "../library/trash.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type LibraryContext = Context<SessionEnv>;

const bodySchema = z.strictObject({
  body: z.string().max(200_000),
  /** A new note: an existing one must not be replaced. */
  create: z.boolean().optional(),
});
const renameSchema = z.strictObject({
  from: notePathSchema,
  to: notePathSchema,
});

function workspaceOf(db: Database, context: LibraryContext): string {
  const workspaceId = context.req.param("ws") ?? "";
  requireMember(db, context.var.userId, workspaceId);
  return workspaceId;
}

function pathOf(context: LibraryContext): string {
  const parsed = notePathSchema.safeParse(context.req.query("path"));
  if (!parsed.success)
    throw new AppError("INVALID_REQUEST", "api:errors.notePath");
  return parsed.data;
}

const handleOf = (db: Database, userId: string) =>
  db.select({ handle: user.handle }).from(user).where(eq(user.id, userId)).get()
    ?.handle ?? "human";

/** Reading: the tree, a note with its links, the search and the link graph. */
function readRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/library/notes", async (context) => {
      const ws = workspaceOf(db, context);
      const notes = await listNotes(dataDir, ws);
      return context.json(
        z.object({ notes: z.array(noteSummarySchema) }).parse({ notes }),
      );
    })
    .get("/workspaces/:ws/library/note", async (context) => {
      const ws = workspaceOf(db, context);
      return context.json(
        noteSchema.parse(await readNote(dataDir, ws, pathOf(context))),
      );
    })
    .get("/workspaces/:ws/library/search", async (context) => {
      const ws = workspaceOf(db, context);
      const query = (context.req.query("q") ?? "").slice(0, 200);
      const hits = await searchNotes(db, dataDir, ws, query);
      return context.json(
        z.object({ hits: z.array(librarySearchHitSchema) }).parse({ hits }),
      );
    })
    .get("/workspaces/:ws/library/graph", async (context) => {
      const ws = workspaceOf(db, context);
      return context.json(
        libraryGraphSchema.parse(await noteGraph(dataDir, ws, pathOf(context))),
      );
    });
}

/** The Notes tab of the library (D-092). */
export function libraryRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .route("/", readRoutes(db, dataDir))
    .put(
      "/workspaces/:ws/library/note",
      jsonBody(bodySchema),
      async (context) => {
        const ws = workspaceOf(db, context);
        const saved = await writeNote(dataDir, ws, {
          path: pathOf(context),
          body: context.req.valid("json").body,
          create: context.req.valid("json").create === true,
          by: handleOf(db, context.var.userId),
        });
        return context.json(noteSummarySchema.parse(saved));
      },
    )
    .post(
      "/workspaces/:ws/library/rename",
      jsonBody(renameSchema),
      async (context) => {
        const ws = workspaceOf(db, context);
        const { from, to } = context.req.valid("json");
        await renameNote(dataDir, ws, from, to);
        return context.body(null, 204);
      },
    )
    .delete("/workspaces/:ws/library/note", async (context) => {
      const ws = workspaceOf(db, context);
      await trashNote(dataDir, ws, pathOf(context));
      return context.body(null, 204);
    });
}
