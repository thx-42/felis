import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, lte } from "drizzle-orm";
import { documentText, followUp } from "../db/schema.ts";
import { enqueueReading } from "../documents/reading-queue.ts";
import { AppError } from "../errors.ts";
import { createEvent, deleteEvent } from "../proactive/planned-events.ts";
import {
  factsOnlyFrom,
  remindersFrom,
  withdrawQuestions,
} from "./document-derived.ts";
import { documentNotFound } from "./document-errors.ts";
import { freeDocumentName } from "./document-files.ts";
import {
  ensureDocumentTables,
  forgetDocument,
  indexDocument,
  sqliteOf,
} from "./document-index.ts";
import { storedDocumentOf } from "./document-note.ts";
import type { DocumentDeps } from "./document-reading-store.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  isNotFound,
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  noteFilePath,
  readNoteContent,
} from "./note-file.ts";
import {
  purgeTrashed,
  type TrashMeta,
  trashedOne,
  trashFiles,
  trashMetaSchema,
  trashRoot,
} from "./trash-folder.ts";

/** A file that is already gone has nothing to move. */
async function moveIfThere(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

function rowOf(deps: DocumentDeps, scope: string, path: string) {
  const row = deps.db
    .select()
    .from(documentText)
    .where(and(eq(documentText.libraryKey, scope), eq(documentText.path, path)))
    .get();
  if (!row) throw documentNotFound(path);
  return {
    ...row,
    addedAt: row.addedAt.getTime(),
    readAt: row.readAt?.getTime() ?? null,
  };
}

/**
 * Moves a file to its library's trash and takes back what felis drew from it:
 * nothing finds it afterwards, and a restore brings it back.
 */
export function removeDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  options: { memberId: string; reminders: boolean },
): Promise<string> {
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    const root = libraryRoot(deps.dataDir, target);
    const content = await readNoteContent(deps.dataDir, target, path);
    const stored = storedDocumentOf(path, content);
    const events = options.reminders
      ? remindersFrom(deps.db, target, path)
      : [];
    const id = randomUUID();
    const meta = trashMetaSchema.parse({
      id,
      path,
      name: stored.name,
      title: stored.title,
      addedBy: stored.addedBy,
      deletedBy: options.memberId,
      deletedAt: Date.now(),
      row: rowOf(deps, libraryKey(target), path),
      reminders: events.map((event) => ({
        workspaceId: event.workspaceId,
        memberId: event.createdByMemberId,
        agentMemberId: event.agentMemberId,
        title: event.title,
        description: event.description,
        start: event.startsAt.getTime(),
        end: event.endsAt.getTime(),
      })),
    });
    const folder = join(trashRoot(deps.dataDir, target), id);
    const files = trashFiles(folder);
    await mkdir(folder, { recursive: true });
    await writeFile(files.meta, JSON.stringify(meta), "utf8");
    await moveIfThere(join(root, path), files.raw);
    await rename(noteFilePath(root, path), files.note);
    sqliteOf(deps.db).transaction(() => {
      const remove = sqliteOf(deps.db).prepare(
        "DELETE FROM card_fact WHERE id = ?",
      );
      for (const fact of factsOnlyFrom(deps.db, target, path)) {
        remove.run(fact.id);
      }
      withdrawQuestions(deps.db, target, path);
      for (const event of events) deleteEvent(deps.db, event.id);
      forgetDocument(deps.db, target, path);
    })();
    return id;
  });
}

function restoreReminders(deps: DocumentDeps, meta: TrashMeta): void {
  for (const one of meta.reminders) {
    if (one.start <= Date.now() || one.agentMemberId === null) continue;
    createEvent(
      deps.db,
      { workspaceId: one.workspaceId, memberId: one.memberId },
      {
        title: one.title,
        description: one.description,
        start: new Date(one.start).toISOString(),
        end: new Date(one.end).toISOString(),
        repeat: "none",
        agentMemberId: one.agentMemberId,
      },
    );
  }
}

/** What was decided about the file follows it, should its name have changed. */
function moveDecisions(
  deps: DocumentDeps,
  scope: string,
  meta: TrashMeta,
  path: string,
): void {
  deps.db
    .update(followUp)
    .set({ docPath: path })
    .where(
      and(
        eq(followUp.libraryKey, scope),
        eq(followUp.docPath, meta.path),
        lte(followUp.createdAt, new Date(meta.deletedAt)),
      ),
    )
    .run();
}

/**
 * Puts a file back. A file that had been read is read again by the agent (its
 * stored text is kept), which writes its facts anew.
 */
export function restoreDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  id: string,
): Promise<string> {
  const scope = libraryKey(target);
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    const meta = await trashedOne(deps.dataDir, target, id);
    const root = libraryRoot(deps.dataDir, target);
    const name = await freeDocumentName(
      root,
      meta.path.slice("documents/".length),
    );
    const path = `documents/${name}`;
    const files = trashFiles(join(trashRoot(deps.dataDir, target), meta.id));
    await mkdir(join(root, "documents"), { recursive: true });
    await moveIfThere(files.raw, join(root, path));
    await rename(files.note, noteFilePath(root, path));
    const readAgain = !["waiting", "failed"].includes(meta.row.status);
    deps.db
      .insert(documentText)
      .values({
        ...meta.row,
        libraryKey: scope,
        path,
        addedAt: new Date(meta.row.addedAt),
        readAt: meta.row.readAt === null ? null : new Date(meta.row.readAt),
        ...(readAgain && {
          status: "pending" as const,
          stage: "queued" as const,
          problem: null,
        }),
      })
      .run();
    const content = await readNoteContent(deps.dataDir, target, path);
    indexDocument(deps.db, target, storedDocumentOf(path, content));
    moveDecisions(deps, scope, meta, path);
    restoreReminders(deps, meta);
    await purgeTrashed(deps.dataDir, target, meta.id);
    if (readAgain) enqueueReading(deps, target, path);
    return path;
  });
}

/** Refused to someone who neither added the file nor manages the workspace. */
export function assertMayDelete(allowed: boolean, path: string): void {
  if (!allowed) {
    throw new AppError("FORBIDDEN", "library:errors.documentDeleteForbidden", {
      params: { path },
    });
  }
}
