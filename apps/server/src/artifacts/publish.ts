import {
  type ArtifactFile,
  type ArtifactKind,
  type ArtifactSummary,
  artifactFileSchema,
  artifactLimits,
  canvasSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { artifact, artifactVersion } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { appEntry } from "./app/app-source.ts";
import { readFiles, toSummary, writeFiles } from "./artifact-store.ts";

export type ArtifactEdit = { path: string; oldText: string; newText: string };

export type ArtifactChange = {
  baseVersion: number;
  authorMemberId: string | null;
  files?: ArtifactFile[] | undefined;
  remove?: string[] | undefined;
  edits?: ArtifactEdit[] | undefined;
  title?: string | undefined;
  /** What the agent's pages must also pass, beyond the files' rules (D-125). */
  check?: ((files: ArtifactFile[]) => void) | undefined;
};

function fileNotFound(path: string, paths: Iterable<string>): AppError {
  return new AppError(
    "ARTIFACT_FILE_NOT_FOUND",
    "artifacts:errors.fileNotFound",
    {
      params: { path, paths: [...paths].join(", ") },
    },
  );
}

function invalidCanvas(detail: string): AppError {
  return new AppError(
    "ARTIFACT_INVALID_CANVAS",
    "artifacts:errors.invalidCanvas",
    {
      params: { detail },
    },
  );
}

function applyEdits(files: Map<string, string>, edits: ArtifactEdit[]): void {
  edits.forEach((edit, position) => {
    const index = position + 1;
    const content = files.get(edit.path);
    if (content === undefined) throw fileNotFound(edit.path, files.keys());
    const occurrences = content.split(edit.oldText).length - 1;
    if (occurrences === 0) {
      throw new AppError(
        "ARTIFACT_EDIT_NOT_FOUND",
        "artifacts:errors.editNotFound",
        { params: { index, path: edit.path } },
      );
    }
    if (occurrences > 1) {
      throw new AppError(
        "ARTIFACT_EDIT_AMBIGUOUS",
        "artifacts:errors.editAmbiguous",
        { params: { index, path: edit.path, count: occurrences } },
      );
    }
    const at = content.indexOf(edit.oldText);
    files.set(
      edit.path,
      content.slice(0, at) +
        edit.newText +
        content.slice(at + edit.oldText.length),
    );
  });
}

function buildFiles(
  current: ArtifactFile[],
  change: ArtifactChange,
): Map<string, string> {
  const files = new Map<string, string>(
    current.map((file) => [file.path, file.content]),
  );
  for (const file of change.files ?? []) files.set(file.path, file.content);
  for (const path of change.remove ?? []) {
    if (!files.has(path)) throw fileNotFound(path, files.keys());
    files.delete(path);
  }
  applyEdits(files, change.edits ?? []);
  return files;
}

function mapToFiles(files: Map<string, string>): ArtifactFile[] {
  return [...files.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([path, content]) => ({ path, content }));
}

function sameFiles(
  files: Map<string, string>,
  current: ArtifactFile[],
): boolean {
  return (
    files.size === current.length &&
    current.every((file) => files.get(file.path) === file.content)
  );
}

function checkCanvas(files: Map<string, string>): void {
  const text = files.get("canvas.json");
  if (text === undefined) throw invalidCanvas("canvas.json is missing");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw invalidCanvas(error instanceof Error ? error.message : String(error));
  }
  const parsed = canvasSchema.safeParse(data);
  if (!parsed.success) throw invalidCanvas(z.prettifyError(parsed.error));
  for (const board of parsed.data.boards) {
    if (!files.has(board.file)) {
      throw new AppError(
        "ARTIFACT_MISSING_BOARD",
        "artifacts:errors.missingBoard",
        { params: { file: board.file } },
      );
    }
  }
}

/** Refuses a version that breaks an artifact's rules (D-119). */
export function checkFiles(kind: ArtifactKind, files: ArtifactFile[]): void {
  if (files.length === 0) {
    throw new AppError("ARTIFACT_EMPTY", "artifacts:errors.empty");
  }
  if (files.length > artifactLimits.files) {
    throw new AppError(
      "ARTIFACT_TOO_MANY_FILES",
      "artifacts:errors.tooManyFiles",
      { params: { max: artifactLimits.files, count: files.length } },
    );
  }
  let size = 0;
  for (const file of files) {
    artifactFileSchema.parse(file);
    size += Buffer.byteLength(file.content, "utf8");
  }
  if (size > artifactLimits.bytes) {
    throw new AppError("ARTIFACT_TOO_LARGE", "artifacts:errors.tooLarge", {
      params: { max: artifactLimits.bytes, size },
    });
  }
  const byPath = new Map<string, string>(
    files.map((file) => [file.path, file.content]),
  );
  if (kind === "app") {
    if (!byPath.has("index.html") && !byPath.has(appEntry)) {
      throw new AppError(
        "ARTIFACT_MISSING_INDEX",
        "artifacts:errors.missingIndex",
      );
    }
    return;
  }
  checkCanvas(byPath);
}

/** The files a change would publish, to look at before it is. */
export function changedFiles(
  db: Database,
  artifactId: string,
  change: ArtifactChange,
): ArtifactFile[] {
  return mapToFiles(
    buildFiles(readFiles(db, artifactId, change.baseVersion), change),
  );
}

export function publishVersion(
  db: Database,
  artifactId: string,
  change: ArtifactChange,
  now = new Date(),
): ArtifactSummary {
  return db.transaction((tx) => {
    const row = tx
      .select()
      .from(artifact)
      .where(eq(artifact.id, artifactId))
      .get();
    if (!row) throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
    if (change.baseVersion !== row.version) {
      throw new AppError("ARTIFACT_CONFLICT", "artifacts:errors.conflict", {
        params: { base: change.baseVersion, current: row.version },
      });
    }
    const current = readFiles(tx, artifactId, row.version);
    const files = buildFiles(current, change);
    const nextFiles = mapToFiles(files);
    checkFiles(row.kind, nextFiles);
    change.check?.(nextFiles);
    const title = change.title ?? row.title;
    if (title === row.title && sameFiles(files, current)) {
      throw new AppError("ARTIFACT_UNCHANGED", "artifacts:errors.unchanged", {
        params: { version: row.version },
      });
    }
    const number = row.version + 1;
    tx.insert(artifactVersion)
      .values({
        artifactId,
        number,
        authorMemberId: change.authorMemberId,
        createdAt: now,
      })
      .run();
    writeFiles(tx, artifactId, number, nextFiles);
    const updated = tx
      .update(artifact)
      .set({ version: number, title, updatedAt: now })
      .where(eq(artifact.id, artifactId))
      .returning()
      .get();
    if (!updated) throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
    return toSummary(updated);
  });
}

/** Publishes a new version holding the files of an earlier one. */
export function restoreVersion(
  db: Database,
  artifactId: string,
  number: number,
  authorMemberId: string | null,
  now = new Date(),
): ArtifactSummary {
  const row = db
    .select()
    .from(artifact)
    .where(eq(artifact.id, artifactId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  const exists = db
    .select({ number: artifactVersion.number })
    .from(artifactVersion)
    .where(
      and(
        eq(artifactVersion.artifactId, artifactId),
        eq(artifactVersion.number, number),
      ),
    )
    .get();
  if (!exists) {
    throw new AppError("NOT_FOUND", "artifacts:errors.versionNotFound", {
      params: { version: number, current: row.version },
    });
  }
  return publishVersion(
    db,
    artifactId,
    {
      baseVersion: row.version,
      authorMemberId,
      files: readFiles(db, artifactId, number),
    },
    now,
  );
}
