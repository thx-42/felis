import {
  type Options,
  query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { AppError } from "../errors.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { noteClaudeLimit } from "../providers/claude/quotas.ts";
import type { CliTurn } from "./bridge.ts";
import { claudeOptions } from "./claude-options.ts";
import { type ClaudeStreamHandlers, followClaude } from "./claude-stream.ts";
import { claudeToolServer, claudeTurnTools } from "./claude-tools.ts";
import { cliBase } from "./cli-base.ts";
import { cliPrompt } from "./cli-prompt.ts";
import { saveSession, sessionOf } from "./cli-session.ts";
import { effortFor } from "./effort.ts";
import {
  createTextWriter,
  type ExecuteDeps,
  type Job,
  startRun,
} from "./execute.ts";
import type { JoinedImage } from "./images.ts";
import { reportActivity } from "./journal.ts";
import type { LoopEnd } from "./loop.ts";
import { threadContext } from "./prompt.ts";

/** The turn's text, with the images it joins as content blocks. */
async function* withImages(
  text: string,
  images: JoinedImage[],
  /** Input stays open until the turn ended: Claude asks for tools over it. */
  ended: Promise<void>,
): AsyncGenerator<SDKUserMessage> {
  yield {
    type: "user",
    parent_tool_use_id: null,
    message: {
      role: "user",
      content: [
        { type: "text", text },
        ...images.map((image) => ({
          type: "image" as const,
          source: {
            type: "base64" as const,
            media_type: image.mediaType as "image/png",
            data: Buffer.from(image.data).toString("base64"),
          },
        })),
      ],
    },
  };
  await ended;
}

/** One turn of Claude; a temporary one writes nothing to disk. */
function ask(
  prompt: { text: string; images: JoinedImage[] },
  ended: Promise<void>,
  settings: Options,
  turn: { resume: string | undefined; temporary: boolean },
) {
  const { resume, temporary } = turn;
  return query({
    prompt:
      prompt.images.length > 0
        ? withImages(prompt.text, prompt.images, ended)
        : prompt.text,
    options: {
      ...settings,
      ...(resume && { resume }),
      ...(temporary && { persistSession: false }),
    },
  });
}

function claudeHandlers(
  deps: ExecuteDeps,
  job: Job,
  input: {
    writer: ReturnType<typeof createTextWriter>;
    source: { id: string };
    seen: string | null;
    remember: (kept: { sessionId: string; seen: string | null }) => void;
  },
): ClaudeStreamHandlers {
  const { writer, source, seen, remember } = input;
  return {
    text: (delta) => writer.push(delta),
    tool: (name) => {
      writer.flush();
      reportActivity(deps, job, name);
    },
    rateLimit: (info) => noteClaudeLimit(source.id, info),
    session: (id) => remember({ sessionId: id, seen }),
    usage: (reported) => {
      job.usage = reported;
    },
  };
}

/** A run on a Claude subscription: Claude's loop, our tools (D-040). */
export async function runClaude(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<LoopEnd> {
  if (!deps.dataDir) throw new AppError("NO_CLAUDE", "runs:errors.noClaude");
  const { file, source, mcp } = await startRun(deps, job, signal);
  const turn: CliTurn = { job, header: file.header, mcp: mcp.offered, signal };
  const toolsKey = Object.keys(claudeTurnTools(deps, turn)).join(",");
  const session = sessionOf(deps.db, job, { providerId: source.id, toolsKey });
  const base = await cliBase(deps, job, { file, answer, mcp });
  const context = threadContext(deps.db, job.threadId);
  const timeZone = context.workspace.timezone;
  // A temporary conversation leaves no session to resume.
  const remember = (kept: { sessionId: string; seen: string | null }) => {
    if (context.thread.temporary) return;
    saveSession(deps.db, job, { providerId: source.id, toolsKey, ...kept });
  };
  const attempt = async (resume: string | undefined) => {
    const prompt = cliPrompt(deps.db, {
      ...base,
      seen: resume ? (session?.seenMessageId ?? null) : null,
    });
    const controller = new AbortController();
    const turnEnded = Promise.withResolvers<void>();
    const stop = () => controller.abort(signal.reason);
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", stop, { once: true });
    signal.throwIfAborted();
    const writer = createTextWriter(deps, job);
    try {
      const settings = await claudeOptions(deps, {
        source,
        model: file.header.model,
        effort: effortFor(file.header, [
          { role: "user", content: prompt.text },
        ]),
        instructions: prompt.instructions,
        tools: claudeToolServer(deps, turn),
        controller,
        locale: workspaceLocale(deps.db, job.workspaceId),
      });
      const messages = ask(prompt, turnEnded.promise, settings, {
        resume,
        temporary: context.thread.temporary,
      });
      return await followClaude(
        messages,
        claudeHandlers(deps, job, {
          writer,
          source,
          seen: prompt.seen,
          remember,
        }),
        timeZone,
        workspaceLocale(deps.db, job.workspaceId),
      );
    } finally {
      turnEnded.resolve();
      signal.removeEventListener("abort", stop);
      writer.flush();
    }
  };
  try {
    const usage = await attempt(session?.sessionId).catch(
      async (error: unknown) => {
        signal.throwIfAborted();
        // A lost session (wiped folder) starts again from a recap.
        if (!session || error instanceof AppError) throw error;
        return attempt(undefined);
      },
    );
    return { status: "done", usage, card: turn.card };
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  }
}
