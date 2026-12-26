import type { RunUsage } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../../errors.ts";
import { recordProviderUsage } from "../../providers/token-cap.ts";
import { threadOpened, turnFailure } from "../codex-run.ts";
import { runCodexTurn } from "../codex-turn.ts";
import { threadContext } from "../prompt.ts";
import { computerSpecs } from "../tools.ts";
import type { SubAgent } from "./types.ts";

/** A sub-agent on a ChatGPT subscription: an ephemeral Codex thread. */
export async function runCodexSubAgent(sub: SubAgent): Promise<string> {
  const { deps, job, source, locale } = sub;
  const pool = deps.codex;
  if (!pool) throw new AppError("NO_CODEX", "runs:errors.noCodex");
  const link = await pool.acquire(source.id, sub.signal);
  let usage: RunUsage | undefined;
  try {
    const dynamicTools = Object.entries(computerSpecs(locale)).map(
      ([name, spec]) => ({
        type: "function",
        name,
        description: spec.description,
        inputSchema: z.toJSONSchema(spec.inputSchema as z.ZodType),
      }),
    );
    const started = await link.rpc.request(
      "thread/start",
      {
        model: sub.delegate.model,
        cwd: link.workDir,
        approvalPolicy: "on-request",
        sandbox: "read-only",
        developerInstructions: sub.instructions,
        ephemeral: true,
        dynamicTools,
      },
      threadOpened,
      { signal: sub.signal },
    );
    // The report is its last message.
    let said = "";
    const clear = () => {
      said = "";
    };
    const timeZone = threadContext(deps.db, job.threadId).workspace.timezone;
    usage = await runCodexTurn(
      {
        signal: sub.signal,
        writer: {
          push: (delta) => {
            said += delta;
          },
          flush: () => undefined,
        },
        nextMessage: clear,
        run: sub.act,
        usage: (reported) => {
          usage = reported;
        },
      },
      link,
      { threadId: started.thread.id, text: sub.task, effort: undefined },
      turnFailure(pool, source.id, timeZone, locale),
    );
    return said.trim();
  } finally {
    recordProviderUsage(
      deps.db,
      { id: sub.named.id, model: sub.delegate.model },
      usage,
    );
    link.release();
  }
}
