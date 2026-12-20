import type { Locale } from "@felis/shared";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import type { Database } from "../db/database.ts";
import {
  artifact,
  type gatewayChat,
  message,
  run,
  toolCall,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { chatOfThread } from "./conversation.ts";
import {
  clearProgress,
  finishRunStream,
  type ProgressState,
} from "./progress.ts";
import { sendToChat } from "./send.ts";
import type { GatewayAdapter, GatewayApprovalPrompt } from "./types.ts";

export type TurnJob = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
};

type ChatRow = typeof gatewayChat.$inferSelect;

export type TurnDeps = {
  db: Database;
  origin: string;
  adapterFor(connectionId: string): GatewayAdapter | undefined;
  progress: ProgressState;
};

function agentMessageOf(
  db: Database,
  job: TurnJob,
): typeof message.$inferSelect | undefined {
  return db
    .select()
    .from(message)
    .where(
      and(
        eq(message.threadId, job.threadId),
        eq(message.authorMemberId, job.agentMemberId),
        eq(message.runId, job.runId),
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .get();
}

function doneParts(
  deps: TurnDeps,
  job: TurnJob,
  locale: Locale,
): { text: string; links: string[] } {
  const db = deps.db;
  const last = agentMessageOf(db, job);
  const started = db
    .select({ startedAt: run.startedAt })
    .from(run)
    .where(eq(run.id, job.runId))
    .get()?.startedAt;
  const created = started
    ? db
        .select()
        .from(artifact)
        .where(
          and(
            eq(artifact.workspaceId, job.workspaceId),
            eq(artifact.threadId, job.threadId),
            eq(artifact.authorMemberId, job.agentMemberId),
            gte(artifact.createdAt, started),
          ),
        )
        .orderBy(asc(artifact.createdAt), asc(artifact.id))
        .all()
    : [];
  const links = created.map((one) =>
    translate(locale, "gateway:links.artifactCreated", {
      title: one.title,
      url: `${deps.origin}/w/${job.workspaceId}/t/${job.threadId}?artifact=${one.id}`,
    }),
  );
  return { text: last?.bodyMd.trim() ?? "", links };
}

async function deliverDone(
  deps: TurnDeps,
  adapter: GatewayAdapter,
  chat: ChatRow,
  job: TurnJob,
  locale: Locale,
): Promise<void> {
  const { text, links } = doneParts(deps, job, locale);
  const streamed = await finishRunStream(
    deps.progress,
    job.runId,
    adapter,
    chat,
    text,
  );
  const body = [streamed ? "" : text, ...links]
    .filter((part) => part !== "")
    .join("\n\n");
  if (body) await sendToChat(adapter, chat, body);
}

function pendingApprovalsOf(db: Database, job: TurnJob) {
  return db
    .select()
    .from(toolCall)
    .where(
      and(
        eq(toolCall.runId, job.runId),
        eq(toolCall.threadId, job.threadId),
        eq(toolCall.status, "pending"),
        eq(toolCall.verdict, "ask"),
      ),
    )
    .orderBy(asc(toolCall.id))
    .all();
}

async function sendApproval(
  adapter: GatewayAdapter,
  chat: ChatRow,
  pending: typeof toolCall.$inferSelect,
  locale: Locale,
): Promise<void> {
  // A role's ask waits for those who manage the workspace, not the asker.
  if (pending.askFrom === "role") {
    const body = translate(locale, "gateway:approval.roleAsked", {
      summary: pending.summary,
    });
    await sendToChat(adapter, chat, body);
    return;
  }
  const allowLabel = translate(locale, "gateway:approval.allow");
  const denyLabel = translate(locale, "gateway:approval.deny");
  if (adapter.supportsButtons && adapter.sendApproval) {
    const prompt: GatewayApprovalPrompt = {
      externalChatId: chat.externalChatId,
      externalThreadId: chat.externalThreadId,
      toolCallId: pending.id,
      summary: pending.summary,
      allowLabel,
      denyLabel,
    };
    await adapter.sendApproval(prompt);
    return;
  }
  const body = [
    translate(locale, "gateway:approval.prompt", {
      summary: pending.summary,
    }),
    translate(locale, "gateway:approval.replyHint"),
  ].join("\n");
  await sendToChat(adapter, chat, body);
}

async function sendWaiting(
  deps: TurnDeps,
  adapter: GatewayAdapter,
  chat: ChatRow,
  job: TurnJob,
  locale: Locale,
): Promise<void> {
  const pending = pendingApprovalsOf(deps.db, job);
  if (pending.length > 0) {
    for (const one of pending) {
      await sendApproval(adapter, chat, one, locale);
    }
    return;
  }
  const last = agentMessageOf(deps.db, job);
  const card = last ? readCard(last.card) : null;
  const question =
    card?.kind === "choices" ? card.question : last?.bodyMd.trim();
  if (question) await sendToChat(adapter, chat, question);
}

/** Delivers a finished or waiting turn to its external chat, if it has one. */
export async function onTurn(
  deps: TurnDeps,
  job: TurnJob,
  status: "done" | "waiting",
): Promise<void> {
  const chat = chatOfThread(deps.db, job.threadId);
  const adapter = chat ? deps.adapterFor(chat.connectionId) : undefined;
  if (!chat || !adapter) {
    clearProgress(deps.progress, job.runId);
    return;
  }
  const locale = workspaceLocale(deps.db, job.workspaceId);
  if (status === "done") {
    await deliverDone(deps, adapter, chat, job, locale);
    return;
  }
  await finishRunStream(deps.progress, job.runId, adapter, chat, undefined);
  await sendWaiting(deps, adapter, chat, job, locale);
}
