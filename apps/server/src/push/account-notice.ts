import { hasRight } from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { readRoleBook } from "../roles/role-book.ts";
import type { PushNotice } from "./pusher.ts";

/** An account said it is full and another took over, or the month's cap is near. */
export type AccountNotice =
  | { kind: "switched"; from: string; to: string }
  | { kind: "near"; spent: number; cap: number };

/** Those who may change the space's limits. */
function keepersOf(db: Database, workspaceId: string): string[] {
  const book = readRoleBook(db, workspaceId);
  return db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), isNotNull(member.userId)))
    .all()
    .flatMap((one) =>
      one.userId !== null && hasRight(book, one.id, "workspace")
        ? [one.userId]
        : [],
    );
}

/** Tells those who keep the space's accounts, on their devices. */
export function accountSender(
  db: Database,
  pusher: { notifyUser(userId: string, notice: PushNotice): Promise<void> },
) {
  return (workspaceId: string, notice: AccountNotice): void => {
    const locale = workspaceLocale(db, workspaceId);
    const near = notice.kind === "near";
    const params: Record<string, string> = near
      ? { spent: notice.spent.toFixed(2), cap: String(notice.cap) }
      : { from: notice.from, to: notice.to };
    const title = translate(
      locale,
      near ? "runs:push.spendNear" : "runs:push.switched",
      params,
    );
    const body = translate(
      locale,
      near ? "runs:push.spendNearBody" : "runs:push.switchedBody",
      params,
    );
    for (const userId of keepersOf(db, workspaceId)) {
      void pusher.notifyUser(userId, {
        title,
        body,
        url: `/w/${workspaceId}/settings?section=providers&tab=${near ? "limits" : "accounts"}`,
        tag: `account-${notice.kind}-${workspaceId}`,
      });
    }
  };
}
