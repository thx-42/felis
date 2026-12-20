import type {
  SDKMessage,
  SDKRateLimitInfo,
} from "@anthropic-ai/claude-agent-sdk";
import { expect, test } from "vitest";
import { claudeQuotas, noteClaudeLimit } from "../providers/claude/quotas.ts";
import { followClaude } from "./claude-stream.ts";

/** What the CLI streams; only the fields felis reads are filled. */
async function* stream(...items: object[]): AsyncIterable<SDKMessage> {
  // The SDK's message types carry many fields the reader ignores.
  for (const item of items) yield item as SDKMessage;
}

const text = (value: string) => ({
  type: "stream_event",
  event: {
    type: "content_block_delta",
    delta: { type: "text_delta", text: value },
  },
});
const start = { type: "stream_event", event: { type: "message_start" } };
const result = {
  type: "result",
  subtype: "success",
  is_error: false,
  result: "",
  usage: { input_tokens: 12, output_tokens: 5 },
};
const limit = (info: Partial<SDKRateLimitInfo>) => ({
  type: "rate_limit_event",
  rate_limit_info: { status: "allowed", ...info },
});

function collect() {
  const seen = { text: "", session: "", limits: [] as SDKRateLimitInfo[] };
  return {
    seen,
    handlers: {
      text: (delta: string) => {
        seen.text += delta;
      },
      session: (id: string) => {
        seen.session = id;
      },
      rateLimit: (info: SDKRateLimitInfo) => seen.limits.push(info),
      tool: () => undefined,
    },
  };
}

test("streams the text, keeps the session and returns the usage", async () => {
  const { seen, handlers } = collect();
  const usage = await followClaude(
    stream(
      { type: "system", subtype: "init", session_id: "s-1" },
      start,
      text("Je regarde"),
      text("."),
      start,
      text("Fini."),
      {
        type: "assistant",
        message: {
          usage: {
            input_tokens: 2,
            cache_read_input_tokens: 10,
            cache_creation_input_tokens: 3,
            output_tokens: 1,
          },
        },
      },
      limit({
        rateLimitType: "five_hour",
        utilization: 0.62,
        resetsAt: 1796400000,
      }),
      result,
    ),
    handlers,
    "Europe/Paris",
  );
  expect(seen.text).toBe("Je regarde.\n\nFini.");
  expect(seen.session).toBe("s-1");
  expect(usage).toEqual({
    inputTokens: 12,
    outputTokens: 5,
    contextTokens: 16,
  });
  expect(seen.limits).toHaveLength(1);
});

test("counts cached tokens and reports usage before an error", async () => {
  const { handlers } = collect();
  const reported: unknown[] = [];
  const usage = {
    input_tokens: 12,
    output_tokens: 5,
    cache_read_input_tokens: 30,
    cache_creation_input_tokens: 7,
  };
  const withUsage = {
    ...handlers,
    usage: (read: unknown) => reported.push(read),
  };
  await expect(
    followClaude(
      stream({ ...result, is_error: true, usage }),
      withUsage,
      "UTC",
    ),
  ).rejects.toMatchObject({ code: "CLAUDE_TURN_FAILED" });
  expect(reported).toEqual([{ inputTokens: 49, outputTokens: 5 }]);
  expect(
    await followClaude(stream({ ...result, usage }), withUsage, "UTC"),
  ).toEqual({ inputTokens: 49, outputTokens: 5 });
});

test("a rejected limit ends the turn with the reset time", async () => {
  const { handlers } = collect();
  const run = followClaude(
    stream(
      limit({
        status: "rejected",
        rateLimitType: "five_hour",
        resetsAt: 1796400000,
      }),
      {
        ...result,
        is_error: true,
      },
    ),
    handlers,
    "Europe/Paris",
  );
  await expect(run).rejects.toMatchObject({ code: "QUOTA_REACHED" });
  await expect(run).rejects.toThrow(/Quota Claude atteint ; remise à zéro le/);
});

test("a failed turn and a stream cut short are errors", async () => {
  const { handlers } = collect();
  await expect(
    followClaude(
      stream(
        { type: "assistant", error: "authentication_failed" },
        { ...result, is_error: true },
      ),
      handlers,
      "UTC",
    ),
  ).rejects.toMatchObject({ code: "CLAUDE_TOKEN_REFUSED" });
  await expect(
    followClaude(stream(start), handlers, "UTC"),
  ).rejects.toMatchObject({
    code: "CLAUDE_STOPPED",
  });
});

test("plan limits are kept per subscription, as percentages", () => {
  noteClaudeLimit("p1", {
    status: "allowed",
    rateLimitType: "five_hour",
    utilization: 0.62,
    resetsAt: 1796400000,
  });
  noteClaudeLimit("p1", {
    status: "allowed",
    rateLimitType: "seven_day",
    utilization: 0.88,
  });
  expect(claudeQuotas("p1")).toEqual({
    primary: {
      usedPercent: 62,
      windowMinutes: 300,
      resetsAt: new Date(1796400000 * 1000).toISOString(),
    },
    secondary: { usedPercent: 88, windowMinutes: 10_080, resetsAt: null },
  });
  expect(claudeQuotas("p2")).toBeNull();
});
