import type { FixedEffort, RunUsage } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import type { CodexLink } from "../providers/codex/pool.ts";
import { type CliResult, type CliTurn, runCliTool } from "./bridge.ts";
import { createTextWriter, type ExecuteDeps } from "./execute.ts";

const turnStarted = z.object({ turn: z.object({ id: z.string() }) });
const delta = z.object({ itemId: z.string(), delta: z.string() });
const usageUpdate = z.object({
  tokenUsage: z.object({
    last: z.object({ inputTokens: z.number(), outputTokens: z.number() }),
  }),
});
const failure = z.object({
  error: z.object({ message: z.string() }),
  willRetry: z.boolean(),
});
const turnError = z.object({
  message: z.string(),
  codexErrorInfo: z.unknown(),
});
const completed = z.object({
  turn: z.object({ status: z.string(), error: turnError.nullable() }),
});
const toolCall = z.object({
  callId: z.string(),
  tool: z.string(),
  arguments: z.unknown(),
});

export type CodexTurnError = z.infer<typeof turnError>;

/** Where a turn's words go, and what runs its calls of our tools. */
export type CodexHooks = {
  signal: AbortSignal;
  writer: { push(delta: string): void; flush(): void };
  /** A new message of the same turn begins. */
  nextMessage(): void;
  run(call: {
    callId: string;
    toolName: string;
    input: unknown;
  }): Promise<CliResult>;
  /** Token usage reported during the turn, kept if it ends early. */
  usage?(usage: RunUsage): void;
};

/** A run's turn: the text goes to the journal, our tools through the bridge. */
export function journalHooks(deps: ExecuteDeps, turn: CliTurn): CodexHooks {
  const writer = createTextWriter(deps, turn.job);
  return {
    signal: turn.signal,
    writer,
    // Separate messages of one turn read as paragraphs.
    nextMessage: () => writer.push("\n\n"),
    run: (call) => {
      // The words before a call are whole in the journal before it acts.
      writer.flush();
      return runCliTool(deps, turn, call);
    },
    usage: (usage) => {
      turn.job.usage = usage;
    },
  };
}

/** Answers what Codex asks during a turn: our tools run, its own are refused. */
async function answer(
  hooks: CodexHooks,
  method: string,
  params: unknown,
): Promise<unknown> {
  if (method === "item/tool/call") {
    const call = toolCall.parse(params);
    const result = await hooks.run({
      callId: call.callId,
      toolName: call.tool,
      input: call.arguments,
    });
    const images = (result.images ?? []).map((image) => ({
      type: "inputImage",
      imageUrl: `data:${image.mimeType};base64,${image.data}`,
    }));
    return {
      contentItems: [{ type: "inputText", text: result.text }, ...images],
      success: true,
    };
  }
  // Codex's own shell and file edits never run on the server (D-041).
  if (
    method === "item/fileChange/requestApproval" ||
    method === "item/commandExecution/requestApproval"
  ) {
    return { decision: "decline" };
  }
  if (method === "applyPatchApproval" || method === "execCommandApproval") {
    return { decision: "denied" };
  }
  throw new AppError("CODEX_UNSUPPORTED", "runs:errors.codexUnsupported", {
    params: { method },
  });
}

type Ended = z.infer<typeof completed>["turn"];

/** Collects the turn's text and usage until Codex says it is over. */
function follow(hooks: CodexHooks, link: CodexLink, threadId: string) {
  const { writer } = hooks;
  const usage: {
    inputTokens: number;
    outputTokens: number;
    contextTokens?: number;
  } = { inputTokens: 0, outputTokens: 0 };
  let lastItem: string | undefined;
  let lastError: string | undefined;
  let unlisten: () => void = () => undefined;
  const ended = new Promise<Ended>((resolve, reject) => {
    void link.closed.then(() =>
      reject(new AppError("CODEX_STOPPED", "runs:errors.codexStopped")),
    );
    unlisten = link.listen(threadId, {
      onRequest: (method, params) => answer(hooks, method, params),
      onNotification(method, params) {
        if (method === "item/agentMessage/delta") {
          const part = delta.parse(params);
          if (lastItem !== undefined && part.itemId !== lastItem)
            hooks.nextMessage();
          lastItem = part.itemId;
          writer.push(part.delta);
        } else if (method === "thread/tokenUsage/updated") {
          const { last } = usageUpdate.parse(params).tokenUsage;
          usage.contextTokens = last.inputTokens + last.outputTokens;
          usage.inputTokens += last.inputTokens;
          usage.outputTokens += last.outputTokens;
          hooks.usage?.({ ...usage });
        } else if (method === "error") {
          const parsed = failure.parse(params);
          if (!parsed.willRetry) lastError = parsed.error.message;
        } else if (method === "turn/completed") {
          resolve(completed.parse(params).turn);
        }
      },
    });
  });
  // Codex may stop before anyone waits for the end of the turn: unheard, that
  // refusal would take the whole server down. Whoever awaits it still gets it.
  ended.catch(() => undefined);
  return {
    ended,
    usage,
    lastError: () => lastError,
    stop: () => unlisten(),
  };
}

/** Runs one Codex turn; "Stop" interrupts it. Throws when the turn failed. */
export async function runCodexTurn(
  hooks: CodexHooks,
  link: CodexLink,
  input: {
    threadId: string;
    text: string;
    effort: FixedEffort | undefined;
    /** Images on the server's disk, joined to the text. */
    images?: string[] | undefined;
    /** JSON Schema the turn's last message must follow. */
    outputSchema?: unknown;
  },
  failed: (error: CodexTurnError | null, fallback?: string) => AppError,
): Promise<RunUsage> {
  const following = follow(hooks, link, input.threadId);
  // An interrupt that fails means the turn already ended: nothing to stop.
  const interrupt = (turnId: string) => () => {
    link.rpc
      .request(
        "turn/interrupt",
        { threadId: input.threadId, turnId },
        z.unknown(),
      )
      .catch(() => undefined);
  };
  try {
    const started = await link.rpc.request(
      "turn/start",
      {
        threadId: input.threadId,
        input: [
          { type: "text", text: input.text, text_elements: [] },
          ...(input.images ?? []).map((path) => ({ type: "localImage", path })),
        ],
        ...(input.effort && { effort: input.effort }),
        ...(input.outputSchema !== undefined && {
          outputSchema: input.outputSchema,
        }),
      },
      turnStarted,
      { signal: hooks.signal },
    );
    const stop = interrupt(started.turn.id);
    // "Stop" may come before Codex confirmed the turn.
    if (hooks.signal.aborted) stop();
    else hooks.signal.addEventListener("abort", stop, { once: true });
    const ended = await following.ended.finally(() =>
      hooks.signal.removeEventListener("abort", stop),
    );
    hooks.signal.throwIfAborted();
    if (ended.status !== "completed") {
      throw failed(ended.error, following.lastError());
    }
    return following.usage;
  } finally {
    following.stop();
    hooks.writer.flush();
  }
}
