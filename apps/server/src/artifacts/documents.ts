import { boardFormats, canvasSchema } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { artifact, artifactBlob, artifactFile } from "../db/schema.ts";

const pageRatio = boardFormats.page.w / boardFormats.page.h;

function isPaged(content: string): boolean {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch (error) {
    // An agent may have left a canvas that does not parse: it is no document.
    if (error instanceof SyntaxError) return false;
    throw error;
  }
  const canvas = canvasSchema.safeParse(json);
  return (
    canvas.success &&
    canvas.data.boards.every(
      ({ w, h }) => Math.abs(w / h - pageRatio) < pageRatio * 0.02,
    )
  );
}

/** The designs whose every board is a sheet of paper: letters, posters, reports. */
export function documentsAmong(
  db: Database,
  designs: readonly { id: string; kind: string }[],
): Set<string> {
  const ids = designs.flatMap((one) => (one.kind === "design" ? [one.id] : []));
  if (ids.length === 0) return new Set();
  const rows = db
    .select({ id: artifact.id, content: artifactBlob.content })
    .from(artifact)
    .innerJoin(
      artifactFile,
      and(
        eq(artifactFile.artifactId, artifact.id),
        eq(artifactFile.version, artifact.version),
        eq(artifactFile.path, "canvas.json"),
      ),
    )
    .innerJoin(artifactBlob, eq(artifactBlob.hash, artifactFile.hash))
    .where(inArray(artifact.id, ids))
    .all();
  return new Set(
    rows.filter((row) => isPaged(row.content)).map((row) => row.id),
  );
}
