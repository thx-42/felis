import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { memberHandles } from "../runs/member-handles.ts";
import { planningIn } from "../runs/plan.ts";
import { agentThreads } from "./idle-review-queries.ts";
import { agentIdleReviewMode } from "./idle-summary.ts";
import {
  readablePlace,
  resumeOne,
  reviewerOf,
  type SessionWhere,
} from "./session-resume.ts";
import {
  listSessionsInput,
  readThreadInput,
  sessionToolNames,
  sessionToolSpecs,
} from "./session-tool-specs.ts";

export { sessionToolNames, sessionToolSpecs };

const maxReadChars = 20_000;

export type SessionToolWhere = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
  now?: Date | undefined;
  resumeThread?:
    | ((threadId: string, agentMemberId: string) => void)
    | undefined;
};

type Answer = { text: string; failed: boolean };

function listRecent(where: SessionWhere, raw: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = listSessionsInput.safeParse(raw ?? {});
  if (!parsed.success) {
    return {
      text: translate(locale, "runs:model.invalidToolInput"),
      failed: true,
    };
  }
  const limit = parsed.data.limit ?? 10;
  const onlyOpen = parsed.data.onlyOpen === true;
  const rows = agentThreads(where.db, where.workspaceId, [
    where.agentMemberId,
    where.reviewer,
  ])
    .map((place) => {
      const last = where.db
        .select({ at: message.createdAt })
        .from(message)
        .where(
          and(eq(message.threadId, place.thread.id), eq(message.hidden, false)),
        )
        .orderBy(desc(message.id))
        .limit(1)
        .get();
      return { place, lastAt: last?.at ?? place.thread.createdAt };
    })
    .filter(({ place }) => {
      if (!onlyOpen) return true;
      const digest = place.thread.digest;
      return Boolean(
        digest && (digest.open.length > 0 || digest.canContinueAlone),
      );
    })
    .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime())
    .slice(0, limit);

  if (rows.length === 0) {
    return {
      text: translate(locale, "runs:model.idleReview.noSessions"),
      failed: false,
    };
  }
  const lines = rows.map(({ place, lastAt }) => {
    const digest = place.thread.digest;
    const parts = [
      `[${place.thread.id}] ${place.thread.title} (${lastAt.toISOString()})`,
    ];
    const summary = digest?.summary ?? place.thread.summary;
    if (summary) parts.push(`  summary: ${summary}`);
    if (digest?.open.length) parts.push(`  open: ${digest.open.join(" | ")}`);
    if (digest?.canContinueAlone) parts.push("  canContinueAlone: true");
    return parts.join("\n");
  });
  return { text: lines.join("\n\n"), failed: false };
}

function readOne(where: SessionWhere, raw: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = readThreadInput.safeParse(raw);
  if (!parsed.success) {
    return {
      text: translate(locale, "runs:model.invalidToolInput"),
      failed: true,
    };
  }
  const place = readablePlace(where, parsed.data.threadId);
  if (!place) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const handles = memberHandles(where.db, where.workspaceId);
  const msgs = where.db
    .select({ authorMemberId: message.authorMemberId, bodyMd: message.bodyMd })
    .from(message)
    .where(
      and(eq(message.threadId, place.thread.id), eq(message.hidden, false)),
    )
    .orderBy(desc(message.id))
    .limit(parsed.data.limit ?? 20)
    .all()
    .reverse()
    .filter((row) => row.bodyMd.trim() !== "");
  if (msgs.length === 0) {
    return {
      text: translate(locale, "runs:model.idleReview.emptyThread"),
      failed: false,
    };
  }
  const text = msgs
    .map(
      (m) =>
        `@${handles.get(m.authorMemberId)?.handle ?? "unknown"}: ${m.bodyMd}`,
    )
    .join("\n\n")
    .slice(-maxReadChars);
  return { text, failed: false };
}

/** Dispatches session inspection and idle-continuation tools through authorize(). */
export function sessionTool(
  where: SessionToolWhere,
  name: string,
  raw: unknown,
): Answer {
  const action = name === "resume_thread" ? "session.resume" : "session.read";
  // Only a hidden review thread works with sessions, for its own human.
  const reviewer = reviewerOf(where.db, where.threadId);
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
    ...(action === "session.resume" && {
      idleReview: {
        mode: agentIdleReviewMode(where.db, where.agentMemberId),
        inReview: reviewer !== undefined,
      },
    }),
  });
  if (verdict !== "allow" || reviewer === undefined) {
    const locale = workspaceLocale(where.db, where.workspaceId);
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const scoped = { ...where, reviewer };
  if (name === "list_recent_sessions") return listRecent(scoped, raw);
  if (name === "read_thread") return readOne(scoped, raw);
  return resumeOne(scoped, raw);
}
