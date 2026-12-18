import type { ProviderPreset } from "@felis/shared";
import { providerBrand } from "../models/provider-brand.ts";

/** A colour token for a provider's badge, tint and gauges. */
const colors: Record<ProviderPreset, string> = {
  "opencode-go": "var(--series-1)",
  deepseek: "var(--series-3)",
  openai: "var(--series-3)",
  anthropic: "var(--series-4)",
  openrouter: "var(--series-2)",
  inception: "var(--series-4)",
  "openai-compatible": "var(--series-other)",
  elevenlabs: "var(--series-other)",
  chatgpt: "var(--series-2)",
  claude: "var(--series-1)",
};

export function providerColor(preset: ProviderPreset): string {
  return colors[preset];
}

export function providerHeading(
  preset: ProviderPreset,
  name: string,
): { label: string; custom: string | null } {
  const { label } = providerBrand(preset);
  return {
    label,
    custom: preset === name || label === name ? null : name,
  };
}

/** The month's figures of an account, when the usage report knows them. */
export type MonthFigures = {
  tokens: number | null;
  cost: number | null;
};
