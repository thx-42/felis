import {
  type AgentFile,
  type Locale,
  type SkillSummary,
  toLocale,
} from "@felis/shared";
import { allowedIn } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { JoinedImage } from "./images.ts";
import { memberHandles } from "./member-handles.ts";
import {
  instructions,
  type TranscriptLine,
  threadContext,
  transcript,
} from "./prompt.ts";
import { compactedContext } from "./prompt-context.ts";
import { runCalls } from "./tool-calls.ts";
import { openingLine } from "./tool-guide.ts";
import { uiPolicyOf } from "./ui-policy.ts";

/** A run relaunched after a restart tells the agent what its actions gave. */
export function interruptedNote(
  db: Database,
  job: { runId: string; workspaceId: string },
): string | undefined {
  const calls = runCalls(db, job.runId).filter((call) => call.resultText);
  if (calls.length === 0) return undefined;
  const locale = workspaceLocale(db, job.workspaceId);
  return [
    translate(locale, "runs:prompt.interrupted"),
    ...calls.map((call) =>
      translate(locale, "runs:prompt.callResult", {
        summary: call.summary,
        result: call.resultText ?? "",
      }),
    ),
  ].join("\n");
}

/** A lost session gets at most this much of the thread back (D-037). */
export const summaryChars = 32_000;

function asText(lines: TranscriptLine[], locale: Locale): string {
  return lines
    .map((line) =>
      line.role === "assistant"
        ? translate(locale, "runs:prompt.you", { content: line.content })
        : line.content,
    )
    .join("\n\n");
}

/** What a new session reads first: the end of the thread before now. */
function recap(earlier: TranscriptLine[], locale: Locale): string {
  if (earlier.length === 0) return "";
  const text = asText(earlier, locale);
  const kept = text.length > summaryChars ? text.slice(-summaryChars) : text;
  const title = translate(locale, "runs:prompt.recap", {
    partial:
      kept.length < text.length
        ? translate(locale, "runs:prompt.recapPartial")
        : "",
  });
  return `${title}\n\n${kept}\n\n---\n\n`;
}

/**
 * The turn input of a subscription CLI: only the messages its session has not
 * seen, or the thread's end when the session is new (D-037).
 */
export function cliPrompt(
  db: Database,
  input: {
    threadId: string;
    agentMemberId: string;
    runId: string;
    file: AgentFile;
    /** Last message the session saw; null for a new session. */
    seen: string | null;
    /** The human's answer, when a restart lost the turn that asked. */
    answer?: string | undefined;
    /** What the lost turn's actions gave, after a restart. */
    note?: string | undefined;
    /** The workspace's skills, listed in the instructions (D-049). */
    skills?: SkillSummary[];
    /** What a message's # files and $ skills bring, by message id. */
    extras?: Map<string, string>;
    /** Images the messages joined, by message id. */
    images?: Map<string, JoinedImage[]>;
    /** Said in the instructions, such as servers that cannot be reached. */
    instructionNote?: string | undefined;
  },
): {
  instructions: string;
  text: string;
  seen: string | null;
  /** The images of the messages this turn reads for the first time. */
  images: JoinedImage[];
} {
  const context = threadContext(db, input.threadId);
  const handles = memberHandles(db, context.workspace.id);
  const locale = toLocale(context.workspace.locale);
  const lines = transcript(db, input, handles, locale);
  const seen = input.seen;
  // Keep the summary outside the size-limited replay of subsequent turns.
  const summary = compactedContext(context.thread, locale);
  // A new session reads the thread up to the agent's last answer as a recap.
  const cut =
    seen === null ? lines.findLastIndex((l) => l.role === "assistant") + 1 : 0;
  const earlier = lines.slice(0, cut);
  const fresh = lines
    .slice(cut)
    .filter(
      (line) => line.role === "user" && (seen === null || line.id > seen),
    );
  const parts = [
    seen === null ? summary : undefined,
    recap(earlier, locale),
    fresh.map((line) => line.content).join("\n\n"),
    input.note ?? "",
    input.answer
      ? translate(locale, "runs:prompt.answer", { answer: input.answer })
      : "",
  ].filter(Boolean);
  let text = parts.join("\n\n");
  if (!text)
    text =
      lines.length === 0
        ? openingLine(input.file, locale)
        : translate(locale, "runs:prompt.resume");
  return {
    instructions: instructions(
      { ...context, freePages: uiPolicyOf(db, input.agentMemberId).freePages },
      input.file,
      handles,
      input.skills ?? [],
      allowedIn(db, input.threadId, [...handles.keys()]),
      input.instructionNote,
    ),
    text,
    seen:
      lines.at(-1)?.id ??
      seen ??
      (summary ? context.thread.summarizedThrough : null),
    images: fresh.flatMap((line) => line.images ?? []),
  };
}
