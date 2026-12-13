import { query } from "@anthropic-ai/claude-agent-sdk";
import { noteClaudeLimit } from "../../providers/claude/quotas.ts";
import { recordProviderUsage } from "../../providers/token-cap.ts";
import { claudeOptions } from "../claude-options.ts";
import { followClaude } from "../claude-stream.ts";
import { claudeServer } from "../claude-tools.ts";
import { threadContext } from "../prompt.ts";
import { computerSpecs } from "../tools.ts";
import type { SubAgent } from "./types.ts";

/** A sub-agent on a Claude subscription: Claude's loop, nothing kept. */
export async function runClaudeSubAgent(sub: SubAgent): Promise<string> {
  const { deps, job, signal, source, locale } = sub;
  const controller = new AbortController();
  const stop = () => controller.abort(signal.reason);
  signal.addEventListener("abort", stop, { once: true });
  // The report is what it says after its last action.
  let said = "";
  try {
    const settings = await claudeOptions(deps, {
      source,
      model: sub.delegate.model,
      instructions: sub.instructions,
      tools: claudeServer(computerSpecs(locale), sub.act),
      controller,
      locale,
    });
    const usage = await followClaude(
      query({
        prompt: sub.task,
        options: { ...settings, persistSession: false },
      }),
      {
        text: (delta) => {
          said += delta;
        },
        tool: () => {
          said = "";
        },
        rateLimit: (info) => noteClaudeLimit(source.id, info),
        session: () => undefined,
      },
      threadContext(deps.db, job.threadId).workspace.timezone,
      locale,
    );
    recordProviderUsage(deps.db, sub.named.id, usage);
    return said.trim();
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
