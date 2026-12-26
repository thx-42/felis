import {
  documentRemovalSchema,
  documentTrashSchema,
  hasRight,
  removedDocumentSchema,
  restoredDocumentSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import {
  factsOnlyFrom,
  remindersFrom,
  visibleFacts,
} from "../library/document-derived.ts";
import {
  assertMayDelete,
  removeDocument,
  restoreDocument,
} from "../library/document-removal.ts";
import { readDocument } from "../library/document-store.ts";
import { memberLabel } from "../library/document-view.ts";
import { changingLibrary } from "../library/library-lock.ts";
import { readNoteContent } from "../library/note-file.ts";
import {
  expiryOf,
  purgeTrashed,
  trashed,
  trashedOne,
} from "../library/trash-folder.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { pathOf } from "./library-document-files.ts";
import type { LibraryAccess, ResolveAccess } from "./library-documents.ts";
import { requireMember, type SessionEnv } from "./session.ts";

/**
 * Who added a file deletes it, and who manages the workspace. A personal
 * library is its owner's alone, already checked. People only: no agent tool
 * reaches these routes.
 */
function mayDelete(
  db: Database,
  context: Context<SessionEnv>,
  { target, workspaceId, memberId }: LibraryAccess,
  addedBy: string | null,
): boolean {
  if (typeof target !== "string" || addedBy === memberId) return true;
  const found = requireMember(db, context.var.userId, workspaceId);
  return (
    found.role === "owner" ||
    hasRight(readRoleBook(db, workspaceId), memberId, "workspace")
  );
}

/** Deleting a file: what it would take with it, then the move to the trash. */
function removalRoutes(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
) {
  const deps = { db, dataDir };
  /** The file as this person may see and delete it, or their refusal. */
  async function fileOf(context: Context<SessionEnv>) {
    const access = resolve(context);
    const path = pathOf(context);
    await readDocument(deps, access.target, path, { viewer: access.viewer });
    const { header } = await readNoteContent(dataDir, access.target, path);
    const addedBy =
      typeof header.added_by === "string" ? header.added_by : null;
    const allowed = mayDelete(db, context, access, addedBy);
    return { access, path, allowed };
  }
  return new Hono<SessionEnv>()
    .get(`${prefix}/documents/removal`, async (context) => {
      const { access, path, allowed } = await fileOf(context);
      const facts = factsOnlyFrom(db, access.target, path);
      return context.json(
        documentRemovalSchema.parse({
          allowed,
          facts: visibleFacts(db, facts, access.viewer),
          reminders: remindersFrom(db, access.target, path).map((event) => ({
            title: event.title,
            start: event.startsAt.toISOString(),
          })),
        }),
      );
    })
    .delete(`${prefix}/documents/one`, async (context) => {
      const { access, path, allowed } = await fileOf(context);
      assertMayDelete(allowed, path);
      const trashId = await removeDocument(deps, access.target, path, {
        memberId: access.memberId,
        reminders: context.req.query("reminders") === "1",
      });
      return context.json(removedDocumentSchema.parse({ trashId }));
    });
}

/** What was deleted, to be put back or erased for good within thirty days. */
function trashRoutes(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
) {
  const deps = { db, dataDir };
  /** Someone else's trashed file is as if it did not exist. */
  async function trashedFile(context: Context<SessionEnv>) {
    const access = resolve(context);
    const meta = await trashedOne(
      dataDir,
      access.target,
      context.req.param("trashId") ?? "",
    );
    assertMayDelete(mayDelete(db, context, access, meta.addedBy), meta.path);
    return { access, meta };
  }
  return new Hono<SessionEnv>()
    .get(`${prefix}/documents/trash`, async (context) => {
      const access = resolve(context);
      const all = await trashed(dataDir, access.target);
      const mine = all.filter((meta) =>
        mayDelete(db, context, access, meta.addedBy),
      );
      const items = await Promise.all(
        mine.map(async (meta) => ({
          id: meta.id,
          name: meta.name,
          title: meta.title,
          deletedBy: await memberLabel(db, meta.deletedBy),
          deletedAt: new Date(meta.deletedAt).toISOString(),
          expiresAt: new Date(expiryOf(meta.deletedAt)).toISOString(),
        })),
      );
      return context.json(documentTrashSchema.parse({ items }));
    })
    .post(`${prefix}/documents/trash/:trashId/restore`, async (context) => {
      const { access, meta } = await trashedFile(context);
      const path = await restoreDocument(deps, access.target, meta.id);
      return context.json(restoredDocumentSchema.parse({ path }));
    })
    .delete(`${prefix}/documents/trash/:trashId`, async (context) => {
      const { access, meta } = await trashedFile(context);
      await changingLibrary(dataDir, access.target, () =>
        purgeTrashed(dataDir, access.target, meta.id),
      );
      return context.body(null, 204);
    });
}

export function documentTrashRoutes(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
) {
  return new Hono<SessionEnv>()
    .route("/", removalRoutes(db, dataDir, prefix, resolve))
    .route("/", trashRoutes(db, dataDir, prefix, resolve));
}
