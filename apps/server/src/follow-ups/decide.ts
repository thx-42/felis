import type { FollowUpDecide } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import { postHumanMessage } from "../api/chat.ts";
import { openDmAt } from "../chat/dms.ts";
import type { Database } from "../db/database.ts";
import { followUp, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { RunService } from "../runs/service.ts";
import { createFollowUpEvent } from "./events.ts";
import {
  type FollowUpRow,
  parseDone,
  type StoredDone,
  toFollowUpView,
} from "./store.ts";

type DecideDeps = {
  db: Database;
  runs: RunService;
  masker: Masker;
};

type Actor = { id: string; userId: string | null };

function applyChoices(
  deps: DecideDeps,
  row: FollowUpRow,
  actor: Actor,
  input: FollowUpDecide,
  text: string,
): StoredDone {
  const hasText = text !== "";
  let done = parseDone(row.done);
  if (input.calendar && !done.calendar) {
    createFollowUpEvent(deps.db, deps.masker, row, "due", {
      type: "approval",
      memberId: actor.id,
    });
    done = { ...done, calendar: "chosen" };
  }
  if (input.reminder && !done.reminder) {
    createFollowUpEvent(deps.db, deps.masker, row, "reminder", {
      type: "approval",
      memberId: actor.id,
    });
    done = { ...done, reminder: true };
  }
  if (input.mail && row.replyTo !== null && actor.userId !== null) {
    postToAgent(
      deps,
      row,
      actor.userId,
      mailRequestBody(deps.db, row, row.replyTo, input.draft),
    );
    done = { ...done, mail: true };
  }
  if (hasText && actor.userId !== null) {
    postToAgent(deps, row, actor.userId, text);
    done = { ...done, text: true };
  }
  return done;
}

function postToAgent(
  deps: DecideDeps,
  row: FollowUpRow,
  userId: string,
  bodyMd: string,
): void {
  const agentMember = deps.db
    .select({ agentId: member.agentId })
    .from(member)
    .where(
      and(
        eq(member.id, row.agentMemberId),
        eq(member.workspaceId, row.workspaceId),
      ),
    )
    .get();
  if (!agentMember?.agentId) {
    throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  }
  const { threadId } = openDmAt(
    deps.db,
    userId,
    agentMember.agentId,
    row.workspaceId,
  );
  postHumanMessage(deps.db, deps.runs, { userId, threadId, bodyMd });
}

function mailRequestBody(
  db: Database,
  row: FollowUpRow,
  replyTo: string,
  draft: string | undefined,
): string {
  const locale = workspaceLocale(db, row.workspaceId);
  const sure = row.replyConfidence >= 90;
  if (draft !== undefined) {
    const quoted = draft
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    const request = translate(
      locale,
      sure ? "followups:message.mailDraft" : "followups:message.mailDraftCheck",
      { replyTo, path: row.docPath, confidence: String(row.replyConfidence) },
    );
    return `${request}\n\n${quoted}`;
  }
  return translate(
    locale,
    sure ? "followups:message.mail" : "followups:message.mailCheck",
    {
      replyTo,
      path: row.docPath,
      confidence: String(row.replyConfidence),
    },
  );
}

function logDecision(
  deps: DecideDeps,
  row: FollowUpRow,
  actorId: string,
  text: string | undefined,
): void {
  recordChange(deps.db, deps.masker, {
    workspaceId: row.workspaceId,
    agentMemberId: row.agentMemberId,
    forMemberId: actorId,
    kind: "people",
    objectType: "followUp",
    objectId: row.id,
    summaryKey: row.status === "done" ? "followUpDecided" : "followUpDismissed",
    summaryParams: { title: row.title },
    before: { status: "proposed" },
    after: {
      status: row.status,
      done: row.done,
      ...(text === undefined ? {} : { text }),
    },
    allowedBy: { type: "approval", memberId: actorId },
  });
}

/**
 * Applies what the person chose on Today's follow-up card: agenda events, the
 * request or words sent to the agent in their private conversation, and the log.
 */
export function decideFollowUp(
  deps: DecideDeps,
  row: FollowUpRow,
  actor: Actor,
  input: FollowUpDecide,
): ReturnType<typeof toFollowUpView> {
  if (row.status !== "proposed") {
    throw new AppError("ALREADY_DECIDED", "followups:errors.alreadyDecided");
  }
  const text = input.text?.trim() ?? "";
  const hasText = text !== "";
  if ((input.mail || hasText) && actor.userId === null) {
    throw new AppError("INVALID_REQUEST", "followups:errors.noAccount");
  }
  if ((input.calendar || input.reminder) && row.dueDate === null) {
    throw new AppError("INVALID_REQUEST", "followups:errors.noDueDate");
  }
  if (input.mail && row.replyTo === null) {
    throw new AppError("INVALID_REQUEST", "followups:errors.noReplyTo");
  }
  const chosen = input.calendar || input.reminder || input.mail || hasText;
  const status = chosen ? "done" : "dismissed";
  const now = new Date();
  // One transaction: a second click finds the card taken, and an event that
  // cannot be added (already past) leaves the card as it was.
  const done = deps.db.transaction(() => {
    const claimed = deps.db
      .update(followUp)
      .set({ status, decidedAt: now })
      .where(and(eq(followUp.id, row.id), eq(followUp.status, "proposed")))
      .run();
    if (claimed.changes !== 1) {
      throw new AppError("ALREADY_DECIDED", "followups:errors.alreadyDecided");
    }
    const applied = applyChoices(deps, row, actor, input, text);
    deps.db
      .update(followUp)
      .set({ done: applied })
      .where(eq(followUp.id, row.id))
      .run();
    return applied;
  });
  const next: FollowUpRow = { ...row, status, done, decidedAt: now };
  logDecision(deps, next, actor.id, hasText ? text : undefined);
  return toFollowUpView(next);
}
