import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  documentProblemSchema,
  documentReadMethodSchema,
  documentStageSchema,
  TRASH_DAYS,
} from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { isNotFound } from "./note-errors.ts";
import { type LibraryTarget, libraryRoot } from "./note-file.ts";

/**
 * `<library>/.documents-trash/<id>/`: the file, its note and what to restore.
 * Apart from the notes' `.trash`, which lists and empties all it holds.
 */

const time = z.number().int();

export const trashMetaSchema = z.object({
  id: z.uuid(),
  path: z.string(),
  name: z.string(),
  title: z.string().nullable(),
  addedBy: z.string().nullable(),
  deletedBy: z.string(),
  deletedAt: time,
  /** The `document_text` row, so that a restore reads nothing again from disk. */
  row: z.object({
    fingerprint: z.string().nullable(),
    status: z.enum(["pending", "read", "waiting", "unclassified", "failed"]),
    stage: documentStageSchema,
    problem: documentProblemSchema.nullable(),
    text: z.string().nullable(),
    method: documentReadMethodSchema.nullable(),
    pages: z.number().int(),
    addedAt: time,
    readAt: time.nullable(),
    revision: z.number().int(),
  }),
  reminders: z.array(
    z.object({
      workspaceId: z.string(),
      memberId: z.string(),
      agentMemberId: z.string().nullable(),
      title: z.string(),
      description: z.string(),
      start: time,
      end: time,
    }),
  ),
});
export type TrashMeta = z.infer<typeof trashMetaSchema>;

export const trashRoot = (dataDir: string, target: LibraryTarget) =>
  join(libraryRoot(dataDir, target), ".documents-trash");

export const trashFiles = (folder: string) => ({
  meta: join(folder, "meta.json"),
  raw: join(folder, "file"),
  note: join(folder, "note.md"),
});

export const expiryOf = (deletedAt: number) =>
  deletedAt + TRASH_DAYS * 86_400_000;

async function metaIn(folder: string): Promise<TrashMeta | null> {
  try {
    const text = await readFile(trashFiles(folder).meta, "utf8");
    return trashMetaSchema.parse(JSON.parse(text));
  } catch (error) {
    if (isNotFound(error)) return null;
    throw new AppError("INVALID_REQUEST", "library:errors.documentNotInTrash", {
      cause: error,
    });
  }
}

async function namesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

/** Newest first. */
export async function trashed(
  dataDir: string,
  target: LibraryTarget,
): Promise<TrashMeta[]> {
  const root = trashRoot(dataDir, target);
  const all = await Promise.all(
    (await namesIn(root)).map((name) => metaIn(join(root, name))),
  );
  return all
    .filter((meta) => meta !== null)
    .sort((a, b) => b.deletedAt - a.deletedAt);
}

export async function trashedOne(
  dataDir: string,
  target: LibraryTarget,
  id: string,
): Promise<TrashMeta> {
  const parsed = z.uuid().safeParse(id);
  const meta = parsed.success
    ? await metaIn(join(trashRoot(dataDir, target), parsed.data))
    : null;
  if (!meta) {
    throw new AppError("NOT_FOUND", "library:errors.documentNotInTrash");
  }
  return meta;
}

/** Erases a file for good. */
export function purgeTrashed(
  dataDir: string,
  target: LibraryTarget,
  id: string,
): Promise<void> {
  return rm(join(trashRoot(dataDir, target), id), {
    recursive: true,
    force: true,
  });
}

/** Erases what stayed its thirty days, in every library. */
export async function sweepDocumentTrash(
  dataDir: string,
  now = Date.now(),
): Promise<void> {
  for (const [folder, kind] of [
    ["workspaces", "workspace"],
    ["agents", "agent"],
  ] as const) {
    for (const id of await namesIn(join(dataDir, folder))) {
      const target = { kind, id };
      for (const meta of await trashed(dataDir, target)) {
        if (expiryOf(meta.deletedAt) <= now) {
          await purgeTrashed(dataDir, target, meta.id);
        }
      }
    }
  }
}
