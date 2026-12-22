import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { card } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { currentRequester, refusalText } from "../permissions/requester.ts";
import { assertDocumentPath } from "./document-files.ts";
import { storedDocumentOf } from "./document-note.ts";
import { type DocumentToolReady, runDocumentTool } from "./document-tools.ts";
import { type LibraryTarget, readNoteContent } from "./note-file.ts";

/**
 * Whose documents an agent may open in this turn: every one, or only those
 * of the member it works for when their roles say "only theirs" (D-297).
 */
export type DocScope = "all" | { memberId: string; uploaderOnly?: boolean };

export function docScopeNow(): DocScope {
  const requester = currentRequester();
  if (!requester || requester.forThem === "owner") return "all";
  return requester.forThem.docScope === "all"
    ? "all"
    : { memberId: requester.memberId };
}

const ownershipSchema = z.object({
  added_by: z.string().nullable().optional(),
  people: z.array(z.string()).optional(),
});

/** The member's own card, if they have one in this workspace. */
function memberCardOf(db: Database, memberId: string): string | null {
  return (
    db
      .select({ id: card.id })
      .from(card)
      .where(and(eq(card.kind, "member"), eq(card.memberId, memberId)))
      .get()?.id ?? null
  );
}

/**
 * A document is theirs when they added it or it is linked to their card: a
 * header that cannot be read belongs to nobody in particular.
 */
export function isTheirs(
  db: Database,
  scope: DocScope,
  header: Record<string, unknown>,
): boolean {
  if (scope === "all") return true;
  const parsed = ownershipSchema.safeParse(header);
  if (!parsed.success) return false;
  if (parsed.data.added_by === scope.memberId) return true;
  if (scope.uploaderOnly) return false;
  const own = memberCardOf(db, scope.memberId);
  return own !== null && (parsed.data.people ?? []).includes(own);
}

/**
 * May the agent open this document in this turn. A document whose companion
 * note is gone belongs to nobody known, so a limited requester cannot open it.
 */
export async function mayOpenDocument(
  where: { db: Database; dataDir: string; target: LibraryTarget },
  scope: DocScope,
  path: string,
): Promise<boolean> {
  if (scope === "all") return true;
  const safePath = assertDocumentPath(path);
  try {
    const content = await readNoteContent(
      where.dataDir,
      where.target,
      safePath,
    );
    return isTheirs(
      where.db,
      scope,
      storedDocumentOf(safePath, content).header,
    );
  } catch (error) {
    // Whose it is cannot be told: it stays closed.
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") {
      return false;
    }
    throw error;
  }
}

/** A document tool opens only a document the requester may see (D-297). */
export async function scopedDocumentTool(
  where: DocumentToolReady,
  name: string,
  raw: unknown,
): Promise<{ text: string; failed: boolean }> {
  const path = z.object({ path: z.string() }).safeParse(raw);
  if (
    path.success &&
    !(await mayOpenDocument(where, docScopeNow(), path.data.path))
  ) {
    return {
      text: refusalText(where.locale, { action: "library.read" }),
      failed: true,
    };
  }
  return runDocumentTool(where, name, raw);
}
