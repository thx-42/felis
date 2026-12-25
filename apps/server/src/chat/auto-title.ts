import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { member, message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { appendEvent } from "../runs/journal.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { threadPlace } from "./access.ts";

const titleSchema = z.object({ sessionTitle: z.string() });

/** The first thing a person asked in a session, and what was answered. */
function opening(deps: ToollessDeps, threadId: string) {
  const said = deps.db
    .select({
      body: message.bodyMd,
      memberId: message.authorMemberId,
      userId: member.userId,
    })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .orderBy(asc(message.id))
    .all()
    .filter((row) => row.body.trim() !== "");
  const asked = said.findIndex((row) => row.userId !== null);
  const answer = said.slice(asked + 1).find((row) => row.userId === null);
  const question = said[asked];
  if (!question?.userId || !answer) return undefined;
  return { question, answer, userId: question.userId };
}

/**
 * Names a session after its first exchange, so it can be found again: the
 * agent that answered gives it a few words, once (D-216). True when it did.
 */
export async function nameSession(
  deps: ToollessDeps,
  threadId: string,
): Promise<string | undefined> {
  const place = threadPlace(deps.db, threadId);
  if (!place) return undefined;
  const { channel, thread: row } = place;
  // Workflows and passing notes name themselves or need none.
  if (row.titled || row.temporary || row.hidden || row.workflowRunId) return;
  // A project's own conversation keeps its name; its sessions get one (D-219).
  if (channel.projectId !== null && row.isMain) return undefined;
  const first = opening(deps, threadId);
  if (!first) return undefined;
  const { workspaceId } = channel;
  const locale = workspaceLocale(deps.db, workspaceId);
  const answered = titleSchema.parse(
    await askWithoutTools(deps, {
      workspaceId,
      agentMemberId: first.answer.memberId,
      userId: first.userId,
      instructions: translate(locale, "chat:sessions.nameIt"),
      message: `${first.question.body}\n\n---\n\n${first.answer.body}`.slice(
        0,
        4000,
      ),
      schema: titleSchema,
      small: true,
      locale,
      signal: AbortSignal.timeout(60_000),
    }),
  );
  const title = answered.sessionTitle.trim().slice(0, 60);
  if (!title) return undefined;
  deps.db
    .update(thread)
    .set({ title, titled: true })
    .where(eq(thread.id, threadId))
    .run();
  // The lists that show it are read again.
  appendEvent(deps.db, workspaceId, "thread.created", {
    threadId,
    channelId: channel.id,
  });
  return workspaceId;
}
