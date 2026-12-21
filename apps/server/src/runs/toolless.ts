import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { apiKeyPresetSchema, type Locale, type RunUsage } from "@felis/shared";
import { APICallError, generateText, Output } from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { homeOf, readSeatFile } from "../agents/seat.ts";
import { provider, workspace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { accountFor } from "../providers/account.ts";
import { apiKeyRefOf, conversationHeaders } from "../providers/presets.ts";
import { recordProviderUsage } from "../providers/token-cap.ts";
import { claudeOptions } from "./claude-options.ts";
import { followClaude } from "./claude-stream.ts";
import { claudeServer } from "./claude-tools.ts";
import { threadOpened, turnFailure } from "./codex-run.ts";
import { runCodexTurn } from "./codex-turn.ts";
import type { ExecuteDeps } from "./execute.ts";

export type ToollessDeps = Pick<
  ExecuteDeps,
  "db" | "vault" | "modelFactory" | "dataDir" | "codex"
>;

/** One question to an agent's model, which answers by a checked JSON. */
export type ToollessAsk = {
  workspaceId: string;
  /** Whose provider and model answer. */
  agentMemberId: string;
  /** Who asked, when someone did: it decides whose account pays. */
  userId?: string | undefined;
  instructions: string;
  message: string;
  schema: z.ZodType;
  locale: Locale;
  signal: AbortSignal;
  /** 0 makes an API-key reading repeatable (Claude and Codex ignore it); a 400 about it is retried without. */
  temperature?: number | undefined;
};

/** The tool Claude Code answers through when a turn has an output format. */
const structuredOutputTool = "StructuredOutput";

type Asker = ToollessAsk & {
  deps: ToollessDeps;
  source: typeof provider.$inferSelect;
  /** The workspace's own row of it: its cap counts the usage. */
  named: typeof provider.$inferSelect;
  model: string;
  timeZone: string;
};

/** The agent's provider and model: whose model reads, without any tool. */
async function askerOf(deps: ToollessDeps, ask: ToollessAsk): Promise<Asker> {
  const { header } = await readSeatFile(deps.db, ask.agentMemberId);
  const source = deps.db
    .select()
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, homeOf(deps.db, ask.agentMemberId)),
        eq(provider.name, header.provider),
      ),
    )
    .get();
  const place = deps.db
    .select({ timezone: workspace.timezone })
    .from(workspace)
    .where(eq(workspace.id, ask.workspaceId))
    .get();
  if (!source || !place) {
    throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
      params: { name: header.provider },
    });
  }
  return {
    ...ask,
    deps,
    // When nobody asked, a lent account is its owner's call.
    named: source,
    source: accountFor(deps.db, source, ask.userId),
    model: header.model,
    timeZone: place.timezone,
  };
}

/**
 * An OpenAI-compatible endpoint is only asked for "some JSON": the schema is
 * not sent with the request, so the model reads it in its instructions.
 */
function answerFormat({ schema, locale }: Asker): string {
  return translate(locale, "runs:model.jsonAnswer", {
    schema: JSON.stringify(z.toJSONSchema(schema)),
  });
}

function refusesTemperature(error: unknown): boolean {
  return (
    APICallError.isInstance(error) &&
    error.statusCode === 400 &&
    /temperature/iu.test(`${error.message} ${error.responseBody ?? ""}`)
  );
}

async function withApiKey(asker: Asker): Promise<unknown> {
  if (asker.temperature === undefined) return askApiKey(asker, undefined);
  try {
    return await askApiKey(asker, asker.temperature);
  } catch (error) {
    // Some models only run at their own temperature: ask once more without one.
    if (!refusesTemperature(error)) throw error;
    return askApiKey(asker, undefined);
  }
}

async function askApiKey(
  asker: Asker,
  temperature: number | undefined,
): Promise<unknown> {
  const { deps, source } = asker;
  const preset = apiKeyPresetSchema.parse(source.preset);
  const result = await generateText({
    model: deps.modelFactory({
      providerName: source.name,
      baseUrl: source.baseUrl,
      apiKey: deps.vault.resolve(source.workspaceId, apiKeyRefOf(source)),
      modelId: asker.model,
      preset,
      // No thread here: the agent is the stable session OpenCode Go asks for.
      headers: conversationHeaders(preset, asker.agentMemberId),
    }),
    instructions: `${asker.instructions}\n\n${answerFormat(asker)}`,
    messages: [{ role: "user", content: asker.message }],
    output: Output.object({ schema: asker.schema }),
    abortSignal: asker.signal,
    ...(temperature === undefined ? {} : { temperature }),
  });
  recordProviderUsage(deps.db, asker.named.id, result.totalUsage);
  return result.output;
}

async function withClaude(asker: Asker): Promise<unknown> {
  const { deps, source, locale } = asker;
  const controller = new AbortController();
  const stop = () => controller.abort(asker.signal.reason);
  if (asker.signal.aborted) controller.abort(asker.signal.reason);
  else asker.signal.addEventListener("abort", stop, { once: true });
  asker.signal.throwIfAborted();
  let usage: RunUsage | undefined;
  try {
    const options = await claudeOptions(deps, {
      source,
      model: asker.model,
      instructions: asker.instructions,
      // No tool of ours: the answer is the turn's structured output.
      tools: claudeServer({}, async () => ({ text: "" })),
      controller,
      locale,
    });
    let output: unknown;
    async function* keepOutput(messages: AsyncIterable<SDKMessage>) {
      for await (const item of messages) {
        if (item.type === "result" && item.subtype === "success") {
          output = item.structured_output;
        }
        yield item;
      }
    }
    const turn = query({
      prompt: asker.message,
      options: {
        ...options,
        mcpServers: {},
        allowedTools: [],
        persistSession: false,
        // Only the answer itself may pass; any other tool is refused.
        canUseTool: async (name, input) =>
          name === structuredOutputTool
            ? { behavior: "allow", updatedInput: input }
            : {
                behavior: "deny",
                message: translate(locale, "runs:model.toolNotAllowed"),
              },
        outputFormat: {
          type: "json_schema",
          schema: z.toJSONSchema(asker.schema),
        },
      },
    });
    const ignore = () => undefined;
    usage = await followClaude(
      keepOutput(turn),
      {
        text: ignore,
        tool: ignore,
        session: ignore,
        rateLimit: ignore,
        usage: (reported) => {
          usage = reported;
        },
      },
      asker.timeZone,
      locale,
    );
    return output;
  } finally {
    asker.signal.removeEventListener("abort", stop);
    recordProviderUsage(deps.db, asker.named.id, usage);
  }
}

async function withCodex(asker: Asker): Promise<unknown> {
  const { deps, source } = asker;
  const pool = deps.codex;
  if (!pool) throw new AppError("NO_CODEX", "runs:errors.noCodex");
  const link = await pool.acquire(source.id, asker.signal);
  let usage: RunUsage | undefined;
  try {
    const started = await link.rpc.request(
      "thread/start",
      {
        model: asker.model,
        cwd: link.workDir,
        approvalPolicy: "never",
        sandbox: "read-only",
        developerInstructions: asker.instructions,
        ephemeral: true,
        dynamicTools: [],
      },
      threadOpened,
      { signal: asker.signal },
    );
    let said = "";
    usage = await runCodexTurn(
      {
        signal: asker.signal,
        writer: {
          push: (delta) => {
            said += delta;
          },
          flush: () => undefined,
        },
        // Only the last message is the answer.
        nextMessage: () => {
          said = "";
        },
        run: async () => ({ text: "" }),
        usage: (reported) => {
          usage = reported;
        },
      },
      link,
      {
        threadId: started.thread.id,
        text: asker.message,
        effort: undefined,
        outputSchema: z.toJSONSchema(asker.schema),
      },
      turnFailure(pool, source.id, asker.timeZone, asker.locale),
    );
    return JSON.parse(said);
  } finally {
    recordProviderUsage(deps.db, asker.named.id, usage);
    link.release();
  }
}

/**
 * Asks the model of an agent, without any tool, for a JSON answer; the caller
 * checks it against its schema. Used by the quarantine (D-081) and the guard
 * (D-094).
 */
export async function askWithoutTools(
  deps: ToollessDeps,
  ask: ToollessAsk,
): Promise<unknown> {
  const asker = await askerOf(deps, ask);
  const preset = asker.source.preset;
  const answer =
    preset === "claude"
      ? withClaude
      : preset === "chatgpt"
        ? withCodex
        : withApiKey;
  return answer(asker);
}
