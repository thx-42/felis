import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { ApiKeyPreset } from "@felis/shared";
import {
  defaultSettingsMiddleware,
  type LanguageModel,
  wrapLanguageModel,
} from "ai";
import { AppError } from "../errors.ts";

/**
 * A provider that stops sending would hold the run, and its computer, for
 * ever: the step fails instead (reasoning counts as output). Some gateways
 * send a tool call's arguments in one piece: writing a large file is silent
 * for minutes (D-281).
 */
export const modelTimeout = { firstChunkMs: 180_000, chunkMs: 300_000 };
export type ModelTimeout = typeof modelTimeout;

export type ModelFactory = (input: {
  preset: ApiKeyPreset;
  providerName: string;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  headers?: Record<string, string>;
}) => LanguageModel;

/**
 * We announce ourselves as felis. Set on the request itself: the SDK's own
 * per-call user agent would otherwise replace the provider's header.
 */
export const asFelis: typeof fetch = (url, init) => {
  const headers = new Headers(init?.headers);
  headers.set("user-agent", "felis");
  return fetch(url, { ...init, headers });
};

/**
 * OpenCode Go models whose `/chat/completions` translation rejects every tool
 * result (checked on 2026-12-11): they are called through `/responses`.
 */
const responsesOnOpenCodeGo = new Set(["subq-savant-1.4-free"]);

/**
 * OpenAI and Anthropic speak their own API (Responses, Messages); every other
 * preset is OpenAI-compatible.
 */
export const apiKeyModel: ModelFactory = (input) => {
  const { preset, baseUrl: baseURL, apiKey, modelId } = input;
  if (preset === "elevenlabs") {
    throw new AppError("VOICE_ONLY_PROVIDER", "providers:errors.voiceOnly");
  }
  const common = {
    baseURL,
    apiKey,
    headers: { ...input.headers },
    fetch: asFelis,
  };
  if (preset === "openai") {
    return createOpenAI(common)(modelId);
  }
  if (preset === "opencode-go" && responsesOnOpenCodeGo.has(modelId)) {
    return wrapLanguageModel({
      model: createOpenAI(common).responses(modelId),
      // OpenCode keeps no response: the history is sent whole, not by reference.
      middleware: defaultSettingsMiddleware({
        settings: { providerOptions: { openai: { store: false } } },
      }),
    });
  }
  if (preset === "anthropic") {
    return wrapLanguageModel({
      model: createAnthropic(common)(modelId),
      // Automatic top-level prompt caching for system, tools, and history (D-282).
      middleware: defaultSettingsMiddleware({
        settings: {
          providerOptions: {
            anthropic: { cacheControl: { type: "ephemeral" } },
          },
        },
      }),
    });
  }
  return createOpenAICompatible({
    ...common,
    name: input.providerName,
    includeUsage: true,
  })(modelId);
};
