import { randomBytes } from "node:crypto";
import type { Locale } from "@felis/shared";
import { desc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { runCalls } from "../runs/tool-calls.ts";
import { readsOutside } from "./outside.ts";
import { outsideNotes, outsideNotesKnown } from "./outside-notes.ts";

/** What reached an agent during one run, sorted by whom it can be trusted. */
export type Entered = {
  /** What the humans asked: the only words the guard takes as orders. */
  request: string;
  /** Text from outside: pages, outputs, other agents. Never orders. */
  outside: string[];
  /** Nobody can answer a question now: a workflow, a heartbeat, a peer. */
  noHuman: boolean;
  /** Who started the work. */
  origin: "human" | "workflow" | "heartbeat" | "agent";
  /** The user whose message started the work, when a human did. */
  requester: string | null;
  /** False when the run's prompt outside texts were evicted or never noted. */
  provenanceKnown: boolean;
};

export const guardTextLimit = 30_000;
const total = 90_000;
const lookBack = 30;

const workflowInput = /<(workflow-input-[0-9a-f]{16})>\n?([\s\S]*)\n?<\/\1>/;

/**
 * Wraps what a workflow's nodes brought in tags the content cannot guess, so
 * that the agent and the guard both tell it from the human's instructions.
 */
export function tagWorkflowInput(input: string): string {
  const tag = `workflow-input-${randomBytes(8).toString("hex")}`;
  return `<${tag}>\n${input}\n</${tag}>`;
}

/** A workflow's message: the human's instructions apart from its input. */
export function splitWorkflowInput(body: string): {
  request: string;
  input: string | undefined;
} {
  const found = workflowInput.exec(body);
  if (!found) return { request: body, input: undefined };
  return { request: body.replace(found[0], "[…]"), input: found[2] };
}

/**
 * Cuts a text for the guard, keeping both ends and saying what was omitted:
 * an injection hidden after the cut must never vanish from its view.
 */
export function guardCut(
  text: string,
  locale: Locale,
  limit: number = guardTextLimit,
): string {
  if (text.length <= limit) return text;
  const markerFor = (omitted: number) =>
    `\n${translate(locale, "runs:model.guard.truncated", { count: omitted })}\n`;
  const keep = Math.max(0, limit - markerFor(text.length - limit).length);
  const head = Math.floor(keep / 2);
  const tail = keep - head;
  const omitted = text.length - head - tail;
  return `${text.slice(0, head)}${markerFor(omitted)}${
    tail > 0 ? text.slice(-tail) : ""
  }`;
}

/** The newest outside texts first kept, within the total budget. */
function budget(texts: string[], locale: Locale): string[] {
  const kept: string[] = [];
  let used = 0;
  let omitted = 0;
  for (let index = texts.length - 1; index >= 0; index -= 1) {
    const text = texts[index] ?? "";
    if (used + text.length > total) {
      for (let rest = index; rest >= 0; rest -= 1) {
        omitted += texts[rest]?.length ?? 0;
      }
      break;
    }
    used += text.length;
    kept.unshift(text);
  }
  if (omitted > 0) {
    kept.unshift(
      translate(locale, "runs:model.guard.omitted", { count: omitted }),
    );
  }
  return kept;
}

function recentMessages(db: Database, threadId: string) {
  return db
    .select({
      body: message.bodyMd,
      author: message.authorMemberId,
      human: member.userId,
      hidden: message.hidden,
    })
    .from(message)
    .leftJoin(member, eq(member.id, message.authorMemberId))
    .where(eq(message.threadId, threadId))
    .orderBy(desc(message.id))
    .limit(lookBack)
    .all();
}

/** The thread's side: who asked, and what other agents said since. */
function fromThread(
  db: Database,
  job: { threadId: string; agentMemberId: string },
  locale: Locale,
): Entered {
  const place = db
    .select({ workflowRunId: thread.workflowRunId, hidden: thread.hidden })
    .from(thread)
    .where(eq(thread.id, job.threadId))
    .get();
  const outside: string[] = [];
  let request = "";
  let requester: string | null = null;
  for (const row of recentMessages(db, job.threadId)) {
    if (row.author === job.agentMemberId) continue;
    // Hidden messages are written by felis or an interface, never trusted
    // as the human's own words: they only join the outside texts.
    if (row.hidden || row.human === null) {
      outside.unshift(guardCut(row.body, locale));
      continue;
    }
    const split = splitWorkflowInput(row.body);
    request = split.request;
    requester = row.human;
    if (split.input !== undefined) {
      outside.unshift(guardCut(split.input, locale));
    }
    break;
  }
  // Another agent spoke last: its message, not a human, started this run.
  const origin: Entered["origin"] =
    place?.workflowRunId != null
      ? "workflow"
      : place?.hidden === true
        ? "heartbeat"
        : outside.length > 0
          ? "agent"
          : "human";
  return {
    request,
    outside,
    noHuman: origin !== "human",
    origin,
    requester: origin === "human" ? requester : null,
    provenanceKnown: true,
  };
}

/**
 * What entered a run so far: the humans' request, and every outside text that
 * reached the agent, from its thread and from the results of its calls.
 */
export function enteredRun(
  db: Database,
  job: {
    runId: string;
    threadId: string;
    agentMemberId: string;
    workspaceId: string;
  },
): Entered {
  const locale = workspaceLocale(db, job.workspaceId);
  const side = fromThread(db, job, locale);
  const results = runCalls(db, job.runId).flatMap((row) =>
    readsOutside(row.toolName) && row.resultText
      ? [guardCut(`${row.toolName}: ${row.resultText}`, locale)]
      : [],
  );
  const notes = outsideNotes(job.runId).map((text) => guardCut(text, locale));
  const provenanceKnown = outsideNotesKnown(job.runId);
  return {
    ...side,
    outside: budget([...notes, ...side.outside, ...results], locale),
    provenanceKnown,
  };
}
