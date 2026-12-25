import type { DossierEntry, DossierEvent } from "@felis/shared";

function currencyDigits(currency: string): number {
  return (
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  );
}

/** Formats an amount stored in minor units, without losing its currency. */
export function formatMoney(
  minor: number,
  currency: string,
  locale: string,
): string {
  const digits = currencyDigits(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    trailingZeroDisplay: "stripIfInteger",
  }).format(minor / 10 ** digits);
}

function amountToInput(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  if (digits === 0) return String(minor);
  const sign = minor < 0 ? "-" : "";
  const absolute = String(Math.abs(minor)).padStart(digits + 1, "0");
  return `${sign}${absolute.slice(0, -digits)}.${absolute.slice(-digits)}`;
}

/** The plain amount shown in a correction field, for the given currency. */
export function amountInput(
  minor: number | null,
  currency: string | null,
): string {
  if (minor === null) return "";
  return amountToInput(minor, currency ?? "EUR");
}

export type ParsedAmount = { ok: true; value: number | null } | { ok: false };

/** Reads a typed amount into exact minor units; empty means no amount. */
export function parseAmount(
  text: string,
  currency: string | null,
): ParsedAmount {
  const clean = text.trim().replace(/[\s\u00a0\u202f]/gu, "");
  if (clean === "") return { ok: true, value: null };
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return { ok: false };
  const digits = currencyDigits(currency);
  const pattern =
    digits === 0
      ? /^(\d+)$/u
      : new RegExp(`^(\\d+)(?:[.,](\\d{1,${digits}}))?$`, "u");
  const match = pattern.exec(clean);
  if (!match) return { ok: false };
  const units = BigInt(match[1] ?? "0");
  const fraction = (match[2] ?? "").padEnd(digits, "0");
  const minor = units * 10n ** BigInt(digits) + BigInt(fraction || "0");
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return { ok: false };
  const value = Number(minor);
  return value > 0 ? { ok: true, value } : { ok: false };
}

/** The event fields sent back when a manager corrects an entry. */
export function eventPayload(entry: DossierEntry): DossierEvent {
  return {
    kind: entry.kind,
    date: entry.date,
    issuer: entry.issuer,
    reference: entry.reference,
    amountMinor: entry.amountMinor,
    currency: entry.currency,
    evidence: entry.evidence,
    confidence: entry.confidence,
  };
}

/** A step's day, short enough for its column: the year only when it is not this one. */
export function formatDay(iso: string, locale: string): string {
  const sameYear = iso.startsWith(String(new Date().getFullYear()));
  return new Intl.DateTimeFormat(locale, {
    ...(sameYear ? { day: "numeric", month: "short" } : { dateStyle: "short" }),
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function formatMonth(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function formatDays(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    value,
  );
}
