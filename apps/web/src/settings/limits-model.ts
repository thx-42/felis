import type { ProviderUsage } from "@felis/shared";

const gibibyte = 1024 ** 3;

/**
 * A number typed in a limit field: null when empty (no limit), undefined when
 * it is not a positive number. A comma works as the decimal point.
 */
export function parseAmount(text: string): number | null | undefined {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** A whole positive number of units, or null; undefined when invalid. */
export function parseWhole(text: string): number | null | undefined {
  const value = parseAmount(text);
  if (value === null || value === undefined) return value;
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

/** Gigabytes typed by the human, as bytes; null for no limit. */
export function parseGigabytes(text: string): number | null | undefined {
  const value = parseAmount(text);
  if (value === null || value === undefined) return value;
  return value > 0 ? Math.round(value * gibibyte) : undefined;
}

/** A field's starting text: the number in the reader's format, or empty. */
export function fieldText(value: number | null, locale: string): string {
  if (value === null) return "";
  return new Intl.NumberFormat(locale, {
    // Enough to save back what was read: a price may be 0.075.
    maximumFractionDigits: 6,
    useGrouping: false,
  }).format(value);
}

/** "1,8 M", "320 k": tokens in short. */
export function compactTokens(tokens: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(tokens);
}

export function monthTokens(usage: ProviderUsage): number {
  return usage.inputTokens + usage.outputTokens;
}

/** The month's cost from the prices per million tokens; null without any price. */
export function estimateDollars(usage: ProviderUsage): number | null {
  const { inputPricePerMillion: input, outputPricePerMillion: output } = usage;
  if (input === null && output === null) return null;
  return (
    (usage.inputTokens * (input ?? 0) + usage.outputTokens * (output ?? 0)) /
    1_000_000
  );
}

export function dollars(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: amount < 10 ? 2 : 0,
  }).format(amount);
}
