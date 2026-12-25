import { expect, test } from "vitest";
import { providerBrand } from "./provider-brand.ts";

test.each([
  ["opencode-go", "opencode", "OpenCode Go", false],
  ["deepseek", "deepseek", "DeepSeek", false],
  ["openai-compatible", null, "Compatible OpenAI", false],
  ["openai", "openai", "OpenAI", false],
  ["anthropic", "anthropic", "Anthropic", false],
  ["openrouter", "openrouter", "OpenRouter", false],
  ["inception", "inception", "Inception", false],
  ["chatgpt", "codex", "Codex", true],
  ["claude", "claude", "Claude", true],
  ["opencode-free", "opencode", "OpenCode Free", true],
] as const)("%s → %s", (preset, brand, label, subscription) => {
  expect(providerBrand(preset)).toEqual({ brand, label, subscription });
});
