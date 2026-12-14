import { createHash, randomInt } from "node:crypto";
import {
  type ArtifactFile,
  type ArtifactKind,
  type ArtifactSummary,
  type ArtifactVisibility,
  artifactSummarySchema,
} from "@felis/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  artifact,
  artifactBlob,
  artifactFile,
  artifactVersion,
} from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { AppError } from "../errors.ts";
import { claimed } from "./chat-thread.ts";
import { checkFiles } from "./publish.ts";
import { stored } from "./stored-visibility.ts";

export type NewArtifact = {
  workspaceId: string;
  kind: ArtifactKind;
  title: string;
  visibility: ArtifactVisibility;
  authorMemberId: string | null;
  threadId: string | null;
  ownerUserId: string | null;
  files: ArtifactFile[];
};

type ArtifactRow = typeof artifact.$inferSelect;
type Reader = Pick<Database, "select">;
type Writer = Pick<Database, "insert">;

const base62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function notFound(): never {
  throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
}

export function toSummary(row: ArtifactRow): ArtifactSummary {
  return artifactSummarySchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    visibility: row.roomId === null ? row.visibility : "room",
    version: row.version,
    authorMemberId: row.authorMemberId,
    threadId: row.threadId,
    chatThreadId: row.chatThreadId,
    roomId: row.roomId,
    ownerUserId: row.ownerUserId,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  });
}

function requireArtifact(db: Reader, id: string): ArtifactRow {
  const row = db.select().from(artifact).where(eq(artifact.id, id)).get();
  if (!row) return notFound();
  return row;
}

function newSlug(): string {
  let slug = "";
  for (let index = 0; index < 16; index += 1) {
    slug += base62.charAt(randomInt(base62.length));
  }
  return slug;
}

function freshSlug(db: Reader): string {
  let slug = newSlug();
  while (
    db
      .select({ id: artifact.id })
      .from(artifact)
      .where(eq(artifact.slug, slug))
      .get()
  ) {
    slug = newSlug();
  }
  return slug;
}

function hashOf(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

/** Writes a version's files, storing each new content once by hash. */
export function writeFiles(
  db: Writer,
  artifactId: string,
  version: number,
  files: ArtifactFile[],
): void {
  for (const file of files) {
    const hash = hashOf(file.content);
    db.insert(artifactBlob)
      .values({
        hash,
        content: file.content,
        size: Buffer.byteLength(file.content, "utf8"),
      })
      .onConflictDoNothing()
      .run();
    db.insert(artifactFile)
      .values({ artifactId, version, path: file.path, hash })
      .run();
  }
}

export function createArtifact(
  db: Database,
  input: NewArtifact,
  now = new Date(),
): ArtifactSummary {
  // A path given twice keeps its last content, as a later edit would.
  const files = [
    ...new Map(input.files.map((file) => [file.path, file])).values(),
  ];
  checkFiles(input.kind, files);
  return db.transaction((tx) => {
    const id = newId();
    tx.insert(artifact)
      .values({
        id,
        workspaceId: input.workspaceId,
        slug: freshSlug(tx),
        kind: input.kind,
        title: input.title,
        ...stored(tx, input.visibility, input.threadId),
        authorMemberId: input.authorMemberId,
        threadId: input.threadId,
        chatThreadId: claimed(tx, input.threadId),
        ownerUserId: input.ownerUserId,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    tx.insert(artifactVersion)
      .values({
        artifactId: id,
        number: 1,
        authorMemberId: input.authorMemberId,
        createdAt: now,
      })
      .run();
    writeFiles(tx, id, 1, files);
    return toSummary(requireArtifact(tx, id));
  });
}

export function getArtifact(
  db: Database,
  id: string,
): ArtifactSummary | undefined {
  const row = db.select().from(artifact).where(eq(artifact.id, id)).get();
  return row ? toSummary(row) : undefined;
}

export function getArtifactBySlug(
  db: Database,
  slug: string,
): ArtifactSummary | undefined {
  const row = db.select().from(artifact).where(eq(artifact.slug, slug)).get();
  return row ? toSummary(row) : undefined;
}

/** The workspace's artifacts, most recently changed first. */
export function listArtifacts(
  db: Database,
  workspaceId: string,
): ArtifactSummary[] {
  return db
    .select()
    .from(artifact)
    .where(eq(artifact.workspaceId, workspaceId))
    .orderBy(desc(artifact.updatedAt))
    .all()
    .map(toSummary);
}

export function listVersions(
  db: Database,
  artifactId: string,
): { number: number; authorMemberId: string | null; createdAt: number }[] {
  return db
    .select({
      number: artifactVersion.number,
      authorMemberId: artifactVersion.authorMemberId,
      createdAt: artifactVersion.createdAt,
    })
    .from(artifactVersion)
    .where(eq(artifactVersion.artifactId, artifactId))
    .orderBy(desc(artifactVersion.number))
    .all()
    .map((row) => ({ ...row, createdAt: row.createdAt.getTime() }));
}

export function readFiles(
  db: Reader,
  artifactId: string,
  version: number,
): ArtifactFile[] {
  return db
    .select({ path: artifactFile.path, content: artifactBlob.content })
    .from(artifactFile)
    .innerJoin(artifactBlob, eq(artifactFile.hash, artifactBlob.hash))
    .where(
      and(
        eq(artifactFile.artifactId, artifactId),
        eq(artifactFile.version, version),
      ),
    )
    .orderBy(asc(artifactFile.path))
    .all();
}

export function readFile(
  db: Database,
  artifactId: string,
  version: number,
  path: string,
): string | undefined {
  return db
    .select({ content: artifactBlob.content })
    .from(artifactFile)
    .innerJoin(artifactBlob, eq(artifactFile.hash, artifactBlob.hash))
    .where(
      and(
        eq(artifactFile.artifactId, artifactId),
        eq(artifactFile.version, version),
        eq(artifactFile.path, path),
      ),
    )
    .get()?.content;
}

export function setVisibility(
  db: Database,
  id: string,
  visibility: ArtifactVisibility,
  now = new Date(),
): ArtifactSummary {
  const row = db
    .update(artifact)
    .set({
      ...stored(db, visibility, requireArtifact(db, id).threadId),
      updatedAt: now,
    })
    .where(eq(artifact.id, id))
    .returning()
    .get();
  if (!row) return notFound();
  return toSummary(row);
}

export function renameArtifact(
  db: Database,
  id: string,
  title: string,
  now = new Date(),
): ArtifactSummary {
  const row = db
    .update(artifact)
    .set({ title, updatedAt: now })
    .where(eq(artifact.id, id))
    .returning()
    .get();
  if (!row) return notFound();
  return toSummary(row);
}

/** Deletes an artifact and the blobs no remaining file points at. */
export function deleteArtifact(db: Database, id: string): void {
  db.transaction((tx) => {
    tx.delete(artifact).where(eq(artifact.id, id)).run();
    tx.run(
      sql`DELETE FROM artifact_blob WHERE hash NOT IN (SELECT hash FROM artifact_file)`,
    );
  });
}
