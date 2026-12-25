import {
  libraryGraphSchema,
  librarySearchHitSchema,
  notePathSchema,
  noteSchema,
  noteSummarySchema,
  notesGraphSchema,
  trashIdSchema,
  trashSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { documentGraph } from "../library/document-graph.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { searchNotes } from "../library/library-index.ts";
import {
  listNotes,
  noteGraph,
  readNote,
  writeNote,
} from "../library/library-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { renameNote } from "../library/note-rename.ts";
import { notesGraph } from "../library/notes-graph.ts";
import {
  emptyTrash,
  listTrash,
  purgeTrashNote,
  restoreTrashNote,
  trashNote,
} from "../library/trash.ts";
import { personalHome } from "../memory/personal-memory.ts";
import { viewerOf } from "../people/card-access.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type LibraryContext = Context<SessionEnv>;
type ResolveTarget = (context: LibraryContext) => LibraryTarget;

const bodySchema = z.strictObject({
  body: z.string().max(200_000),
  /** A new note: an existing one must not be replaced. */
  create: z.boolean().optional(),
  /** The `updatedAt` of the note as it was opened: a newer one is kept. */
  unchangedSince: z.iso.datetime().optional(),
});
const renameSchema = z.strictObject({
  from: notePathSchema,
  to: notePathSchema,
});

function workspaceTarget(db: Database): ResolveTarget {
  return (context) => {
    const workspaceId = context.req.param("ws") ?? "";
    requireMember(db, context.var.userId, workspaceId);
    return workspaceId;
  };
}

function personalAgentTarget(db: Database): ResolveTarget {
  return (context) => {
    const agentId = context.req.param("id") ?? "";
    const home = personalHome(db, context.var.userId, agentId);
    return { kind: "agent", id: home.agentId };
  };
}

function pathOf(context: LibraryContext): string {
  const parsed = notePathSchema.safeParse(context.req.query("path"));
  if (!parsed.success)
    throw new AppError("INVALID_REQUEST", "api:errors.notePath");
  return parsed.data;
}

function trashIdOf(context: LibraryContext): string {
  const parsed = trashIdSchema.safeParse(context.req.query("id"));
  if (!parsed.success)
    throw new AppError("INVALID_REQUEST", "api:errors.notePath");
  return parsed.data;
}

const handleOf = (db: Database, userId: string) =>
  db.select({ handle: user.handle }).from(user).where(eq(user.id, userId)).get()
    ?.handle ?? "human";

/** Reading: the tree, a note with its links, the search and the link graph. */
function readRoutes(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveTarget,
) {
  return new Hono<SessionEnv>()
    .get(`${prefix}/notes`, async (context) => {
      const target = resolve(context);
      const notes = await listNotes(dataDir, target);
      return context.json(
        z.object({ notes: z.array(noteSummarySchema) }).parse({ notes }),
      );
    })
    .get(`${prefix}/notes/graph`, async (context) => {
      const target = resolve(context);
      const graph = await notesGraph(dataDir, target);
      return context.json(notesGraphSchema.parse(graph));
    })
    .get(`${prefix}/trash`, async (context) => {
      const target = resolve(context);
      const notes = await listTrash(dataDir, target);
      return context.json(trashSchema.parse({ notes }));
    })
    .get(`${prefix}/note`, async (context) => {
      const target = resolve(context);
      return context.json(
        noteSchema.parse(await readNote(dataDir, target, pathOf(context))),
      );
    })
    .get(`${prefix}/search`, async (context) => {
      const target = resolve(context);
      const query = (context.req.query("q") ?? "").slice(0, 200);
      const hits = await searchNotes(db, dataDir, target, query);
      return context.json(
        z.object({ hits: z.array(librarySearchHitSchema) }).parse({ hits }),
      );
    })
    .get(`${prefix}/graph`, async (context) => {
      const target = resolve(context);
      const path = pathOf(context);
      if (path.startsWith("documents/")) {
        const workspaceId = workspaceOfLibrary(db, target);
        const memberId =
          typeof target === "object" && target.kind === "agent"
            ? personalHome(db, context.var.userId, target.id).ownerMemberId
            : requireMember(db, context.var.userId, workspaceId).id;
        const viewer = viewerOf(db, workspaceId, memberId);
        return context.json(
          libraryGraphSchema.parse(
            await documentGraph({ db, dataDir }, target, path, viewer),
          ),
        );
      }
      return context.json(
        libraryGraphSchema.parse(await noteGraph(dataDir, target, path)),
      );
    });
}

function mountLibrary(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveTarget,
) {
  return new Hono<SessionEnv>()
    .route("/", readRoutes(db, dataDir, prefix, resolve))
    .put(`${prefix}/note`, jsonBody(bodySchema), async (context) => {
      const target = resolve(context);
      const { body, create, unchangedSince } = context.req.valid("json");
      const saved = await writeNote(
        dataDir,
        target,
        {
          path: pathOf(context),
          body,
          create: create === true,
          by: handleOf(db, context.var.userId),
        },
        unchangedSince,
      );
      return context.json(noteSummarySchema.parse(saved));
    })
    .post(`${prefix}/rename`, jsonBody(renameSchema), async (context) => {
      const target = resolve(context);
      const { from, to } = context.req.valid("json");
      await renameNote(dataDir, target, from, to);
      return context.body(null, 204);
    })
    .delete(`${prefix}/note`, async (context) => {
      const target = resolve(context);
      await trashNote(dataDir, target, pathOf(context));
      return context.body(null, 204);
    })
    .post(
      `${prefix}/trash/restore`,
      jsonBody(z.strictObject({ id: trashIdSchema })),
      async (context) => {
        const target = resolve(context);
        const { id } = context.req.valid("json");
        await restoreTrashNote(dataDir, target, id);
        return context.body(null, 204);
      },
    )
    .delete(`${prefix}/trash/note`, async (context) => {
      const target = resolve(context);
      await purgeTrashNote(dataDir, target, trashIdOf(context));
      return context.body(null, 204);
    })
    .delete(`${prefix}/trash`, async (context) => {
      const target = resolve(context);
      await emptyTrash(dataDir, target);
      return context.body(null, 204);
    });
}

/** The Notes tab of a workspace library (D-092) and a personal agent's library (D-290). */
export function libraryRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .route(
      "/",
      mountLibrary(db, dataDir, "/workspaces/:ws/library", workspaceTarget(db)),
    )
    .route(
      "/",
      mountLibrary(db, dataDir, "/agents/:id/library", personalAgentTarget(db)),
    );
}
