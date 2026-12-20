import { randomInt } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { memberCode } from "../db/schema.ts";
import {
  codeAlphabet,
  hashCode,
  normalizeCode,
  prefixAlphabet,
  randomChars,
} from "../gateway/code-text.ts";

export type MemberCodeKind = "link" | "claim";

/** A link code waits a day for its person; a claim code ten minutes (D-296). */
const lifetimeMs: Record<MemberCodeKind, number> = {
  link: 24 * 3_600_000,
  claim: 10 * 60_000,
};

/** Sent from a messaging app like a pairing code; typed in felis as six digits. */
function newCode(kind: MemberCodeKind): string {
  if (kind === "claim") return String(randomInt(0, 1_000_000)).padStart(6, "0");
  return `${randomChars(3, prefixAlphabet)}-${randomChars(4, codeAlphabet)}`;
}

/** A new code for this member; any earlier one of the same kind stops working. */
export function createMemberCode(
  db: Database,
  input: { workspaceId: string; memberId: string; kind: MemberCodeKind },
  now = new Date(),
): { code: string; expiresAt: Date } {
  const code = newCode(input.kind);
  const expiresAt = new Date(now.getTime() + lifetimeMs[input.kind]);
  db.transaction((tx) => {
    tx.update(memberCode)
      .set({ consumedAt: now })
      .where(
        and(
          eq(memberCode.memberId, input.memberId),
          eq(memberCode.kind, input.kind),
          isNull(memberCode.consumedAt),
        ),
      )
      .run();
    tx.insert(memberCode)
      .values({
        id: newId(),
        ...input,
        codeHash: hashCode(normalizeCode(code)),
        expiresAt,
        consumedAt: null,
        createdAt: now,
      })
      .run();
  });
  return { code, expiresAt };
}

export type FoundCode = typeof memberCode.$inferSelect;

/** The code's row while it can still be used; `expired` once its time is up. */
export function findMemberCode(
  db: Pick<Database, "select">,
  kind: MemberCodeKind,
  text: string,
  workspaceId?: string,
): FoundCode | "expired" | undefined {
  const row = db
    .select()
    .from(memberCode)
    .where(
      and(
        eq(memberCode.kind, kind),
        eq(memberCode.codeHash, hashCode(normalizeCode(text))),
        isNull(memberCode.consumedAt),
        workspaceId ? eq(memberCode.workspaceId, workspaceId) : undefined,
      ),
    )
    .get();
  if (!row) return undefined;
  return row.expiresAt.getTime() > Date.now() ? row : "expired";
}

/** Uses the code once: false when someone else just did. */
export function consumeMemberCode(
  db: Pick<Database, "update">,
  id: string,
  now = new Date(),
): boolean {
  return (
    db
      .update(memberCode)
      .set({ consumedAt: now })
      .where(
        and(
          eq(memberCode.id, id),
          isNull(memberCode.consumedAt),
          gt(memberCode.expiresAt, now),
        ),
      )
      .run().changes === 1
  );
}
