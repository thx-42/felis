import type { ProviderPreset } from "@felis/shared";
import type { Brand } from "./brand-logo.tsx";

type ProviderBrand = {
  brand: Brand | null;
  label: string;
  subscription: boolean;
};

const brands: Record<ProviderPreset, ProviderBrand> = {
  "opencode-go": {
    brand: "opencode",
    label: "OpenCode Go",
    subscription: false,
  },
  deepseek: { brand: "deepseek", label: "DeepSeek", subscription: false },
  openai: { brand: "openai", label: "OpenAI", subscription: false },
  anthropic: { brand: "anthropic", label: "Anthropic", subscription: false },
  openrouter: { brand: "openrouter", label: "OpenRouter", subscription: false },
  inception: { brand: "inception", label: "Inception", subscription: false },
  "openai-compatible": {
    brand: null,
    label: "Compatible OpenAI",
    subscription: false,
  },
  elevenlabs: { brand: null, label: "ElevenLabs", subscription: false },
  chatgpt: { brand: "codex", label: "Codex", subscription: true },
  "opencode-free": {
    brand: "opencode",
    label: "OpenCode Free",
    subscription: true,
  },
  claude: { brand: "claude", label: "Claude", subscription: true },
};

/** The brand and French label of a provider preset. */
export function providerBrand(preset: ProviderPreset): ProviderBrand {
  return brands[preset];
}
