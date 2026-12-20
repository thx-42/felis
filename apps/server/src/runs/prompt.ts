import {
  type AgentFile,
  type Locale,
  type SkillSummary,
  toLocale,
} from "@felis/shared";
import type { ModelMessage } from "ai";
import { eq } from "drizzle-orm";
import { artifactOfThread } from "../artifacts/chat-thread.ts";
import { allowedIn } from "../chat/access.ts";
import { readCard } from "../chat/card.ts";
import { modelHistory } from "../chat/lineage.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  channel,
  member,
  thread,
  user,
  workspace,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { gatewayOfThread, gatewayPromptOf } from "../gateway/thread-context.ts";
import { translate } from "../i18n/i18n.ts";
import { skillCatalog } from "../skills/use-skill.ts";
import type { JoinedImage } from "./images.ts";
import {
  attachContext,
  compactedContext,
  formatStamp,
} from "./prompt-context.ts";
import { requestNote } from "./request-note.ts";
import { cardAsText, openingLine, toolGuide } from "./tool-guide.ts";

export function threadContext(db: Database, threadId: string) {
  const row = db
    .select({ thread, channel, workspace })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .innerJoin(workspace, eq(workspace.id, channel.workspaceId))
    .where(eq(thread.id, threadId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
  /** The artifact whose own conversation this is (D-245). */
  const about = artifactOfThread(db, threadId);
  return { ...row, about, gateway: gatewayOfThread(db, threadId) };
}

export function memberHandles(db: Database, workspaceId: string) {
  const rows = db
    .select({ id: member.id, human: user.handle, bot: agent.handle })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.workspaceId, workspaceId))
    .all();
  return new Map(
    rows.map((row) => [
      row.id,
      {
        handle: row.human ?? row.bot ?? "inconnu",
        kind: row.human ? "humain" : "agent",
      },
    ]),
  );
}

export type Handles = ReturnType<typeof memberHandles>;

export function instructions(
  context: ReturnType<typeof threadContext>,
  file: AgentFile,
  handles: Handles,
  skills: SkillSummary[],
  /** The members who are in this channel. */
  present: string[],
  /** What this run should know, such as servers it cannot reach. */
  note?: string,
): string {
  const { workspace: space, channel: room } = context;
  const members = [...handles]
    .filter(([id]) => present.includes(id))
    .map(([, entry]) => entry)
    .map(({ handle, kind }) => `@${handle} (${kind})`)
    .join(", ");
  const locale = toLocale(space.locale);
  const name = room.name ?? "";
  const place =
    room.kind === "dm"
      ? translate(locale, "runs:prompt.dm")
      : room.projectId !== null
        ? translate(locale, "runs:prompt.projectPlace", { name })
        : translate(locale, "runs:prompt.room", { name });
  return [
    file.body.trim(),
    "---",
    translate(locale, "runs:prompt.identity", {
      handle: file.header.handle,
      workspace: space.name,
      locale: space.locale,
      timezone: space.timezone,
    }),
    translate(locale, "runs:prompt.conversation", {
      place,
      members,
    }),
    context.about &&
      translate(locale, "runs:prompt.aboutArtifact", {
        title: context.about.title,
        slug: context.about.slug,
      }),
    translate(locale, "runs:prompt.handles"),
    translate(locale, "runs:prompt.contextBlock"),
    translate(locale, "runs:prompt.narration"),
    gatewayPromptOf(context.gateway, locale, space.id),
    !context.gateway && toolGuide(file, locale),
    skillCatalog(skills, locale),
    note,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The start of a message, on one line, as a reply quotes it. */
function excerpt(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > 200 ? `${line.slice(0, 200)}…` : line;
}

export type TranscriptLine = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Images the message joined, for the models that read them. */
  images?: JoinedImage[] | undefined;
};

type ThreadRow = ReturnType<typeof modelHistory>["rows"][number];

/**
 * Places messages that were held until a run finished after that run's own
 * messages, so the next turn reads them in the order they were actually seen.
 */
function orderedForModel(rows: ThreadRow[]): ThreadRow[] {
  const lastOfRun = new Map<string, ThreadRow>();
  for (const row of rows) {
    if (row.runId) lastOfRun.set(row.runId, row);
  }
  const deferred = new Map<string, ThreadRow[]>();
  const kept: ThreadRow[] = [];
  for (const row of rows) {
    const anchor = row.duringRunId ? lastOfRun.get(row.duringRunId) : undefined;
    const afterAnchor =
      anchor !== undefined &&
      (row.delivery === "later" ||
        (row.deliveredAt !== null &&
          row.deliveredAt.getTime() >= anchor.createdAt.getTime()));
    if (afterAnchor) {
      const list = deferred.get(anchor.id) ?? [];
      list.push(row);
      deferred.set(anchor.id, list);
    } else {
      kept.push(row);
    }
  }
  if (deferred.size === 0) return kept;
  return kept.flatMap((row) => [row, ...(deferred.get(row.id) ?? [])]);
}

/** The thread as the agent sees it, without the messages of this run. */
export function transcript(
  db: Database,
  input: {
    threadId: string;
    agentMemberId: string;
    runId: string;
    /** What a message's # files and $ skills bring, by message id. */
    extras?: Map<string, string> | undefined;
    images?: Map<string, JoinedImage[]> | undefined;
  },
  handles: Handles,
  locale: Locale,
  timezone = "UTC",
): TranscriptLine[] {
  const { threadId, agentMemberId, runId } = input;
  const { rows } = modelHistory(db, threadId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const authorOf = (memberId: string) =>
    handles.get(memberId)?.handle ??
    translate(locale, "runs:prompt.unknownAuthor");
  // What came during this run reaches it through its steps, or after it.
  return orderedForModel(
    rows.filter((row) => row.runId !== runId && row.duringRunId !== runId),
  ).map((row) => {
    const card = readCard(row.card);
    if (row.authorMemberId === agentMemberId) {
      const content = [row.bodyMd, ...(card ? [cardAsText(card, locale)] : [])]
        .filter(Boolean)
        .join("\n\n");
      return { id: row.id, role: "assistant", content };
    }
    const note = requestNote(row.bodyMd, locale);
    const stamp = formatStamp(row.createdAt, locale, timezone);
    const said = `[${stamp}] ${translate(locale, "runs:prompt.message", {
      author: authorOf(row.authorMemberId),
      body: row.bodyMd,
    })}`;
    // A goal another agent suggests: it is on the card, not in the words.
    const goal = card?.kind === "goal" && cardAsText(card, locale);
    const answered = row.replyToId ? byId.get(row.replyToId) : undefined;
    const reply =
      answered &&
      translate(locale, "runs:prompt.replyTo", {
        author: authorOf(answered.authorMemberId),
        excerpt: excerpt(answered.bodyMd),
      });
    return {
      id: row.id,
      role: "user",
      content: [reply, said, goal, input.extras?.get(row.id), note]
        .filter(Boolean)
        .join("\n\n"),
      images: input.images?.get(row.id),
    };
  });
}

function history(
  db: Database,
  input: Parameters<typeof transcript>[1],
  handles: Handles,
  locale: Locale,
  timezone: string,
): ModelMessage[] {
  return transcript(db, input, handles, locale, timezone).map(
    ({ role, content, images }): ModelMessage =>
      role === "user" && images && images.length > 0
        ? {
            role,
            content: [
              { type: "text", text: content },
              ...images.map((image) => ({
                type: "file" as const,
                data: image.data,
                mediaType: image.mediaType,
              })),
            ],
          }
        : { role, content },
  );
}

/**
 * The compacted history is followed by the run's
 * own steps. Messages of the run itself (its posts, the answers it got) are
 * already in its steps.
 */
export function buildPrompt(
  db: Database,
  input: {
    threadId: string;
    agentMemberId: string;
    runId: string;
    file: AgentFile;
    steps: ModelMessage[];
    skills?: SkillSummary[];
    extras?: Map<string, string>;
    images?: Map<string, JoinedImage[]> | undefined;
    note?: string | undefined;
  },
): { instructions: string; messages: ModelMessage[] } {
  const context = threadContext(db, input.threadId);
  const handles = memberHandles(db, context.workspace.id);
  const locale = toLocale(context.workspace.locale);
  const { timezone } = context.workspace;
  const messages = history(db, input, handles, locale, timezone);
  const last = messages.at(-1);
  if (input.steps.length === 0) {
    if (!last) {
      messages.push({
        role: "user",
        content: openingLine(input.file, locale),
      });
    } else if (last.role === "assistant") {
      messages.push({
        role: "user",
        content: translate(locale, "runs:prompt.resume"),
      });
    }
  }
  attachContext(messages, input.note);
  const recap = compactedContext(context.thread, locale);
  if (recap) messages.unshift({ role: "user", content: recap });
  messages.push(...input.steps);
  return {
    instructions: instructions(
      context,
      input.file,
      handles,
      input.skills ?? [],
      allowedIn(db, input.threadId, [...handles.keys()]),
    ),
    messages,
  };
}
