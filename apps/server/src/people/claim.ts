import type { Locale, MemberClaimPreview } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  gatewayConnection,
  gatewayLink,
  member,
  workspace,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { readRoleBook } from "../roles/role-book.ts";
import {
  consumeMemberCode,
  createMemberCode,
  type FoundCode,
  findMemberCode,
} from "./member-codes.ts";

/** What a person writes, alone, to get the code that makes them an account. */
const accountWords = new Set([
  "mon compte",
  "my account",
  "mi cuenta",
  "mein konto",
  "アカウント",
  "我的账户",
  "/account",
  "/compte",
]);

export function isAccountRequest(text: string): boolean {
  return accountWords.has(
    text
      .trim()
      .toLowerCase()
      .replace(/[.!?…]+$/u, ""),
  );
}

/** The answer to « mon compte » in a private chat: a code, or why there is none. */
export function accountRequestReply(
  db: Database,
  linked: { memberId: string; userId: string | null },
  locale: Locale,
): string {
  if (linked.userId !== null) {
    return translate(locale, "gateway:people.alreadyAccount");
  }
  const seat = db
    .select({ workspaceId: member.workspaceId })
    .from(member)
    .where(eq(member.id, linked.memberId))
    .get();
  if (!seat) throw new AppError("NOT_FOUND", "api:errors.orgMemberUnknown");
  const { code } = createMemberCode(db, {
    workspaceId: seat.workspaceId,
    memberId: linked.memberId,
    kind: "claim",
  });
  return translate(locale, "gateway:people.claimCode", { code });
}

const attemptWindowMs = 10 * 60_000;
const maxAttempts = 5;
const attempts = new Map<string, number[]>();

/** Six digits are few: a human gets five tries every ten minutes. */
function admitAttempt(userId: string, now = Date.now()): void {
  const list = (attempts.get(userId) ?? []).filter(
    (at) => at > now - attemptWindowMs,
  );
  if (list.length >= maxAttempts) {
    throw new AppError("TOO_MANY_TRIES", "api:errors.claimTooManyTries");
  }
  attempts.set(userId, [...list, now]);
}

function usableCode(db: Database, userId: string, text: string): FoundCode {
  admitAttempt(userId);
  const found = findMemberCode(db, "claim", text);
  if (found === "expired") {
    throw new AppError("INVALID_REQUEST", "api:errors.claimExpired");
  }
  if (!found) throw new AppError("NOT_FOUND", "api:errors.claimUnknown");
  const already = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.workspaceId, found.workspaceId), eq(member.userId, userId)),
    )
    .get();
  if (already) {
    throw new AppError("CLAIM_ALREADY_MEMBER", "api:errors.claimAlreadyMember");
  }
  return found;
}

/** Who the code is about, for « C’est moi » before anything changes. */
export function previewClaim(
  db: Database,
  userId: string,
  code: string,
): MemberClaimPreview {
  const found = usableCode(db, userId, code);
  const row = db
    .select({ name: member.displayName, workspace: workspace.name })
    .from(member)
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .where(and(eq(member.id, found.memberId), isNull(member.userId)))
    .get();
  if (!row?.name) throw new AppError("NOT_FOUND", "api:errors.claimUnknown");
  const roles = readRoleBook(db, found.workspaceId)
    .roles.filter((role) => role.memberIds.includes(found.memberId))
    .map((role) => role.name);
  const networks = db
    .selectDistinct({ network: gatewayConnection.network })
    .from(gatewayLink)
    .innerJoin(
      gatewayConnection,
      eq(gatewayConnection.id, gatewayLink.connectionId),
    )
    .where(eq(gatewayLink.memberId, found.memberId))
    .all()
    .map((one) => one.network);
  return { name: row.name, workspaceName: row.workspace, roles, networks };
}

/**
 * The person becomes this account: same member, so their roles, links,
 * conversations and documents stay theirs. Their old name is kept.
 */
export function claimMember(
  db: Database,
  userId: string,
  code: string,
): { workspaceId: string; memberId: string } {
  const found = usableCode(db, userId, code);
  db.transaction((tx) => {
    if (!consumeMemberCode(tx, found.id)) {
      throw new AppError("NOT_FOUND", "api:errors.claimUnknown");
    }
    const changed = tx
      .update(member)
      .set({ userId })
      .where(and(eq(member.id, found.memberId), isNull(member.userId)))
      .run();
    if (changed.changes !== 1) {
      throw new AppError("NOT_FOUND", "api:errors.claimUnknown");
    }
  });
  return { workspaceId: found.workspaceId, memberId: found.memberId };
}
