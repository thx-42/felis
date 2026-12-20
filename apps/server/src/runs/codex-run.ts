import { createHash } from "node:crypto";
import type { AgentFile, Locale } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { CodexLink, CodexPool } from "../providers/codex/pool.ts";
import type { CliTurn } from "./bridge.ts";
import { cliBase } from "./cli-base.ts";
import { cliPrompt } from "./cli-prompt.ts";
import { saveSession, sessionOf } from "./cli-session.ts";
import { cliToolSpecs } from "./cli-specs.ts";
import type { CodexTurnError } from "./codex-turn.ts";
import { journalHooks, runCodexTurn } from "./codex-turn.ts";
import { effortFor } from "./effort.ts";
import {
  type ExecuteDeps,
  type Job,
  type RunMcp,
  startRun,
} from "./execute.ts";
import type { LoopEnd } from "./loop.ts";
import { threadContext } from "./prompt.ts";
import { toolsOfRun } from "./tools-of-run.ts";

export const threadOpened = z.object({ thread: z.object({ id: z.string() }) });

type Opened = {
  threadId: string;
  toolsKey: string;
  prompt: ReturnType<typeof cliPrompt>;
};

/**
 * A Codex thread keeps what it was opened with: any change of a tool, a new
 * server behind the search included, needs another thread. "direct" replaces
 * those opened while Codex's own tools were still offered (D-055).
 */
export function codexToolsKey(tools: readonly unknown[]): string {
  const digest = createHash("sha256").update(JSON.stringify(tools));
  return `direct:${digest.digest("hex")}`;
}

/**
 * Resumes the agent's Codex thread for this conversation, or starts one with
 * a recap of the thread when it is new or lost (D-037).
 */
async function openThread(
  deps: ExecuteDeps,
  job: Job,
  link: CodexLink,
  input: {
    file: AgentFile;
    providerId: string;
    answer: string | undefined;
    mcp: RunMcp;
    signal: AbortSignal;
  },
): Promise<Opened> {
  const { file, providerId, answer, mcp, signal } = input;
  const tools = cliToolSpecs(
    toolsOfRun(deps, job, { header: file.header, mcp: mcp.offered }),
  );
  const toolsKey = codexToolsKey(tools);
  const base = await cliBase(deps, job, { file, answer, mcp });
  const settings = {
    model: file.header.model,
    cwd: link.workDir,
    approvalPolicy: "on-request",
    sandbox: "read-only",
  };
  const session = sessionOf(deps.db, job, { providerId, toolsKey });
  if (session) {
    const prompt = cliPrompt(deps.db, { ...base, seen: session.seenMessageId });
    // A refused resume (wiped folder, other machine) means a lost session.
    const resumed = await link.rpc
      .request(
        "thread/resume",
        {
          threadId: session.sessionId,
          ...settings,
          developerInstructions: prompt.instructions,
        },
        threadOpened,
        { signal },
      )
      .catch(() => undefined);
    // A lost session starts again from a recap.
    if (resumed) return { threadId: resumed.thread.id, toolsKey, prompt };
  }
  const prompt = cliPrompt(deps.db, { ...base, seen: null });
  const started = await link.rpc.request(
    "thread/start",
    {
      ...settings,
      developerInstructions: prompt.instructions,
      // Codex writes nothing of a temporary conversation to disk.
      ...(threadContext(deps.db, job.threadId).thread.temporary && {
        ephemeral: true,
      }),
      dynamicTools: tools.map((spec) => ({ type: "function", ...spec })),
    },
    threadOpened,
    { signal },
  );
  return { threadId: started.thread.id, toolsKey, prompt };
}

const quotaErrors = new Set(["usageLimitExceeded", "rateLimitExceeded"]);

/** The error a failed turn ends the run with; quota errors say when to retry. */
export function turnFailure(
  pool: CodexPool,
  providerId: string,
  timeZone: string,
  locale: Locale,
) {
  return (error: CodexTurnError | null, fallback?: string): AppError => {
    const info = error?.codexErrorInfo;
    if (typeof info === "string" && quotaErrors.has(info)) {
      const quotas = pool.quotas(providerId);
      const full = [quotas?.primary, quotas?.secondary].find(
        (window) => window && window.usedPercent >= 100 && window.resetsAt,
      );
      const time = full?.resetsAt
        ? translate(locale, "runs:errors.quotaReset", {
            date: new Intl.DateTimeFormat(locale, {
              dateStyle: "short",
              timeStyle: "short",
              timeZone,
            }).format(new Date(full.resetsAt)),
          })
        : "";
      return new AppError("QUOTA_REACHED", "runs:errors.chatgptQuotaReached", {
        params: { time },
      });
    }
    const detail =
      error?.message ??
      fallback ??
      translate(locale, "runs:errors.unknownReason");
    return new AppError("CODEX_TURN_FAILED", "runs:errors.codexTurnFailed", {
      params: { detail },
    });
  };
}

/** A run on a ChatGPT subscription: Codex's loop, our tools (D-041). */
export async function runCodex(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<LoopEnd> {
  const pool = deps.codex;
  if (!pool) {
    throw new AppError("NO_CODEX", "runs:errors.noCodex");
  }
  const { file, source, mcp } = await startRun(deps, job, signal);
  const link = await pool.acquire(source.id, signal);
  try {
    const opened = await openThread(deps, job, link, {
      file,
      providerId: source.id,
      answer,
      mcp,
      signal,
    });
    // A temporary conversation is never resumed: it starts from a recap.
    if (!threadContext(deps.db, job.threadId).thread.temporary) {
      saveSession(deps.db, job, {
        providerId: source.id,
        toolsKey: opened.toolsKey,
        sessionId: opened.threadId,
        seen: opened.prompt.seen,
      });
    }
    const turn: CliTurn = {
      job,
      header: file.header,
      mcp: mcp.offered,
      signal,
    };
    const text = opened.prompt.text;
    const effort = effortFor(file.header, [{ role: "user", content: text }]);
    const timeZone = threadContext(deps.db, job.threadId).workspace.timezone;
    const usage = await runCodexTurn(
      journalHooks(deps, turn),
      link,
      {
        threadId: opened.threadId,
        text,
        effort,
        images: opened.prompt.images.map((image) => image.path),
      },
      turnFailure(
        pool,
        source.id,
        timeZone,
        workspaceLocale(deps.db, job.workspaceId),
      ),
    );
    return { status: "done", usage, card: turn.card };
  } finally {
    link.release();
  }
}
