import type { Locale } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { opencodeOf } from "../providers/opencode/cli.ts";
import { runOpencodeTurn } from "../providers/opencode/turn.ts";
import type { CliTurn } from "./bridge.ts";
import { cliBase } from "./cli-base.ts";
import { cliPrompt } from "./cli-prompt.ts";
import {
  createTextWriter,
  type ExecuteDeps,
  type Job,
  startRun,
} from "./execute.ts";
import type { LoopEnd } from "./loop.ts";
import { serveTurnTools } from "./opencode-tools.ts";
import { threadContext } from "./prompt.ts";

const refusal = z.object({
  data: z.object({
    status: z.number().optional(),
    errorName: z.string().optional(),
    retryAfterMs: z.number().optional(),
  }),
});

/** The free allowance used up says when it comes back; anything else, why. */
export function opencodeFailure(
  error: unknown,
  timeZone: string,
  locale: Locale,
  now = Date.now(),
): AppError {
  if (error instanceof AppError) return error;
  const data = refusal.safeParse(error).data?.data;
  if (data?.errorName === "provider.free-limit" || data?.status === 429) {
    const time = data.retryAfterMs
      ? translate(locale, "runs:errors.quotaReset", {
          date: new Intl.DateTimeFormat(locale, {
            dateStyle: "short",
            timeStyle: "short",
            timeZone,
          }).format(new Date(now + data.retryAfterMs)),
        })
      : "";
    return new AppError("QUOTA_REACHED", "runs:errors.opencodeQuotaReached", {
      params: { time },
      cause: error,
    });
  }
  const detail =
    error instanceof Error && error.message
      ? error.message
      : translate(locale, "runs:errors.unknownReason");
  return new AppError(
    "OPENCODE_TURN_FAILED",
    "runs:errors.opencodeTurnFailed",
    { params: { detail }, cause: error },
  );
}

/** A run on OpenCode's free models: its loop, our tools (D-410). */
export async function runOpencode(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<LoopEnd> {
  if (!deps.dataDir) {
    throw new AppError("NO_OPENCODE", "runs:errors.noOpencode");
  }
  const cli = opencodeOf(deps.dataDir);
  const { file, mcp } = await startRun(deps, job, signal);
  const turn: CliTurn = { job, header: file.header, mcp: mcp.offered, signal };
  // Each turn is a new session, which reads the thread again as a recap.
  const prompt = cliPrompt(deps.db, {
    ...(await cliBase(deps, job, { file, answer, mcp })),
    seen: null,
  });
  const writer = createTextWriter(deps, job);
  const tools = await serveTurnTools(deps, turn, () => writer.flush());
  let last: string | undefined;
  try {
    const usage = await runOpencodeTurn({
      cli,
      model: file.header.model,
      instructions: prompt.instructions,
      text: prompt.text,
      images: prompt.images,
      tools,
      signal,
      onText: (delta, messageId) => {
        // Separate messages of one turn read as paragraphs.
        if (last !== undefined && messageId !== last) writer.push("\n\n");
        last = messageId ?? last;
        writer.push(delta);
      },
    });
    signal.throwIfAborted();
    return { status: "done", usage, card: turn.card };
  } catch (error) {
    signal.throwIfAborted();
    throw opencodeFailure(
      error,
      threadContext(deps.db, job.threadId).workspace.timezone,
      workspaceLocale(deps.db, job.workspaceId),
    );
  } finally {
    writer.flush();
    await tools.close();
  }
}
