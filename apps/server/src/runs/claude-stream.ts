import type {
  SDKMessage,
  SDKRateLimitInfo,
} from "@anthropic-ai/claude-agent-sdk";
import { defaultLocale, type Locale, type RunUsage } from "@felis/shared";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";

export type ClaudeStreamHandlers = {
  text(delta: string): void;
  /** The model starts writing the input of one of our tools. */
  tool(name: string): void;
  session(id: string): void;
  rateLimit(info: SDKRateLimitInfo): void;
  /** Usage reported by the result message, before a failure is thrown. */
  usage?(usage: RunUsage): void;
};

function usageOf(message: Extract<SDKMessage, { type: "result" }>): RunUsage {
  const {
    input_tokens,
    output_tokens,
    cache_read_input_tokens,
    cache_creation_input_tokens,
  } = message.usage;
  return {
    inputTokens:
      input_tokens +
      (cache_read_input_tokens ?? 0) +
      (cache_creation_input_tokens ?? 0),
    outputTokens: output_tokens,
  };
}

function quotaError(
  limit: SDKRateLimitInfo | undefined,
  timeZone: string,
  locale: Locale,
): AppError {
  const time = limit?.resetsAt
    ? translate(locale, "runs:errors.quotaReset", {
        date: new Intl.DateTimeFormat(locale, {
          dateStyle: "short",
          timeStyle: "short",
          timeZone,
        }).format(new Date(limit.resetsAt * 1000)),
      })
    : "";
  return new AppError("QUOTA_REACHED", "runs:errors.claudeQuotaReached", {
    params: { time },
  });
}

/**
 * Reads a Claude turn: text to the journal, session id and plan limits to
 * their keepers, usage at the end. Throws when the turn failed.
 */
export async function followClaude(
  messages: AsyncIterable<SDKMessage>,
  handlers: ClaudeStreamHandlers,
  timeZone: string,
  locale: Locale = defaultLocale,
): Promise<RunUsage> {
  let wrote = false;
  let contextTokens: number | undefined;
  let rejected: SDKRateLimitInfo | undefined;
  let refusal: string | undefined;
  for await (const message of messages) {
    if (message.type === "system" && message.subtype === "init") {
      handlers.session(message.session_id);
    } else if (message.type === "stream_event") {
      const { event } = message;
      // Separate messages of one turn read as paragraphs.
      if (event.type === "message_start" && wrote) handlers.text("\n\n");
      if (
        event.type === "content_block_start" &&
        event.content_block.type === "tool_use"
      ) {
        handlers.tool(event.content_block.name.replace("mcp__felis__", ""));
      }
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        handlers.text(event.delta.text);
        wrote = true;
      }
    } else if (message.type === "rate_limit_event") {
      handlers.rateLimit(message.rate_limit_info);
      if (message.rate_limit_info.status === "rejected")
        rejected = message.rate_limit_info;
    } else if (message.type === "assistant") {
      if (message.error) refusal = message.error;
      const usage = message.message?.usage;
      if (usage)
        contextTokens =
          usage.input_tokens +
          (usage.cache_read_input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0) +
          usage.output_tokens;
    } else if (message.type === "result") {
      const usage = usageOf(message);
      if (contextTokens !== undefined) usage.contextTokens = contextTokens;
      handlers.usage?.(usage);
      if (rejected || refusal === "rate_limit")
        throw quotaError(rejected, timeZone, locale);
      if (refusal === "authentication_failed") {
        throw new AppError(
          "CLAUDE_TOKEN_REFUSED",
          "runs:errors.claudeTokenRefused",
        );
      }
      if (message.is_error) {
        const detail =
          message.subtype === "success" ? message.result : message.subtype;
        throw new AppError(
          "CLAUDE_TURN_FAILED",
          "runs:errors.claudeTurnFailed",
          {
            params: { detail: refusal ?? detail },
          },
        );
      }
      return usage;
    }
  }
  throw new AppError("CLAUDE_STOPPED", "runs:errors.claudeStopped");
}
