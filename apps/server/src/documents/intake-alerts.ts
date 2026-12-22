import { hasRight } from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import { member } from "../db/schema.ts";
import type { DocumentDeps } from "../library/document-reading-store.ts";
import { postDossierAlerts } from "../library/dossier-alerts.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { readerSeat } from "./reading-agent.ts";

/**
 * Pieces from the scanner, mail or rooms have nobody who brought them: their
 * new dossier anomalies go to whoever manages the workspace (D-318).
 */
export async function alertManagers(deps: DocumentDeps, workspaceId: string) {
  const seat = readerSeat(deps.db, workspaceId);
  if (!seat) return;
  const book = readRoleBook(deps.db, workspaceId);
  const managers = deps.db
    .select({ id: member.id, role: member.role })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), isNotNull(member.userId)))
    .all()
    .filter((m) => m.role === "owner" || hasRight(book, m.id, "workspace"));
  for (const { id } of managers)
    await postDossierAlerts({
      source: "feed",
      deps,
      workspaceId,
      agentMemberId: seat.memberId,
      memberId: id,
    });
}
