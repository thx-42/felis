import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { dossierAlert } from "../db/schema.ts";
import { type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { readerMayTell, readerThread } from "../people/reader-dm.ts";
import { today } from "./document-note.ts";
import { dossierReport } from "./dossier-analysis.ts";
import { visibleEvents } from "./dossier-store.ts";

const shown = 10;

type Where = {
  deps: { db: Database; dataDir: string };
  workspaceId: string;
  agentMemberId: string;
  memberId: string;
  source: "feed" | "upload";
};

type Anomaly = ReturnType<typeof dossierReport>["anomalies"][number];

/** Same dossier, same kind, same pieces: the same anomaly, told once. */
function keyOf(anomaly: Anomaly): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        anomaly.dossierId,
        anomaly.kind,
        [...anomaly.eventIds].sort(),
      ]),
    )
    .digest("hex");
}

function alreadyTold(db: Database, memberId: string, keys: string[]) {
  if (!keys.length) return new Set<string>();
  return new Set(
    db
      .select({ key: dossierAlert.alertKey })
      .from(dossierAlert)
      .where(
        and(
          eq(dossierAlert.memberId, memberId),
          inArray(dossierAlert.alertKey, keys),
        ),
      )
      .all()
      .map((row) => row.key),
  );
}

/**
 * After a reading, tells the member who brought the files, in their DM with
 * the reader, the dossier anomalies they were never told about (D-318).
 */
export async function postDossierAlerts(where: Where): Promise<number> {
  const { deps, workspaceId, agentMemberId, memberId } = where;
  const { db } = deps;
  if (!readerMayTell(agentMemberId)) return 0;
  const entries = await visibleEvents(
    { ...deps, target: workspaceId },
    where.source === "feed" ? "all" : { memberId, uploaderOnly: true },
    undefined,
    where.source === "feed",
  );
  const report = dossierReport(entries, today());
  const keyed = report.anomalies.map((a) => ({ a, key: keyOf(a) }));
  const told = alreadyTold(
    db,
    memberId,
    keyed.map((k) => k.key),
  );
  const fresh = keyed.filter((k, i) => {
    const first = keyed.findIndex((other) => other.key === k.key) === i;
    return first && !told.has(k.key);
  });
  if (!fresh.length) return 0;
  const threadId = readerThread({ db, workspaceId, agentMemberId }, memberId);
  if (!threadId) return 0;
  const locale = workspaceLocale(db, workspaceId);
  const say = (key: string, params?: Record<string, string | number>) =>
    translate(locale, `library:dossierAlerts.${key}` as TextKey, params);
  const lines = fresh.slice(0, shown).map(({ a }) => {
    const dossier = report.dossiers.find((d) => d.id === a.dossierId);
    return `- ${say("line", {
      kind: say(`kinds.${a.kind}`),
      issuer: dossier?.issuer ?? "",
      reference: dossier?.reference ?? "",
    })}`;
  });
  if (fresh.length > shown)
    lines.push(say("more", { count: fresh.length - shown }));
  postMessage(db, {
    threadId,
    authorMemberId: agentMemberId,
    bodyMd: [say("intro", { count: fresh.length }), ...lines].join("\n"),
  });
  const sentAt = new Date();
  db.insert(dossierAlert)
    .values(fresh.map((k) => ({ memberId, alertKey: k.key, sentAt })))
    .onConflictDoNothing()
    .run();
  return fresh.length;
}
