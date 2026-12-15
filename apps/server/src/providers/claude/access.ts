import {
  type Options,
  type Query,
  query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { defaultLocale } from "@felis/shared";
import { AppError } from "../../errors.ts";
import { translate } from "../../i18n/i18n.ts";
import { claudeEnv } from "./env.ts";

const timeoutMs = 60_000;

export type ClaudeAccess = {
  /** One tiny real turn; throws AppError CLAUDE_TOKEN_REFUSED if Claude refuses the token. */
  verify(input: { configDir: string; token: string }): Promise<void>;
  /** Model aliases the CLI offers (no network call). */
  models(input: { configDir: string; token: string }): Promise<string[]>;
};

function baseOptions(input: {
  configDir: string;
  token: string;
  controller: AbortController;
}): Options {
  return {
    cwd: input.configDir,
    env: claudeEnv(input),
    tools: [],
    settingSources: [],
    persistSession: false,
    abortController: input.controller,
  };
}

/** What `verify` asks Claude, without the SDK's own default system prompt. */
export function verifyOptions(input: {
  configDir: string;
  token: string;
  controller: AbortController;
}): Options {
  return {
    ...baseOptions(input),
    systemPrompt: translate(defaultLocale, "providers:prompts.accessCheck"),
    model: "haiku",
    maxTurns: 1,
  };
}

/**
 * A prompt stream that stays open without emitting anything: `query()` keeps
 * its CLI process alive for control requests such as `supportedModels()`.
 */
function silentPrompt(): AsyncIterable<SDKUserMessage> {
  return {
    [Symbol.asyncIterator]() {
      let release: (() => void) | undefined;
      return {
        next: () =>
          new Promise<IteratorResult<SDKUserMessage>>((resolve) => {
            release = () => resolve({ done: true, value: undefined });
          }),
        return: async () => {
          release?.();
          return { done: true, value: undefined };
        },
      };
    },
  };
}

/**
 * Waits for the CLI to be gone, where `close()` only asks it to leave: until
 * then it writes in its folder, even one a removed subscription just lost.
 */
async function ended(q: Query): Promise<void> {
  await q.return(undefined);
}

function refused(): AppError {
  return new AppError("CLAUDE_TOKEN_REFUSED", "providers:errors.tokenRefused");
}

export const claudeAccess: ClaudeAccess = {
  async verify(input) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const q: Query = query({
        prompt: translate(defaultLocale, "providers:prompts.replyOk"),
        options: verifyOptions({ ...input, controller }),
      });
      try {
        for await (const message of q) {
          if (message.type === "assistant" && message.error) throw refused();
          if (message.type === "result" && message.is_error) throw refused();
        }
      } finally {
        await ended(q);
      }
    } catch (cause) {
      if (cause instanceof AppError) throw cause;
      throw new AppError(
        "CLAUDE_UNAVAILABLE",
        "providers:errors.claudeUnavailable",
        {
          cause,
        },
      );
    } finally {
      clearTimeout(timer);
    }
  },

  async models(input) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let q: Query | undefined;
    try {
      q = query({
        prompt: silentPrompt(),
        options: baseOptions({ ...input, controller }),
      });
      const supported = await q.supportedModels();
      return supported
        .map((model) => model.value)
        .filter((value) => value !== "default");
    } finally {
      if (q) await ended(q);
      clearTimeout(timer);
    }
  },
};
