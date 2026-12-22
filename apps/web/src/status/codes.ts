import type { TFunction } from "i18next";

/** Codes the server writes into a health report, with their explanation in the catalog. */
export const knownHealthCodes = [
  "GATEWAY_ERROR",
  "GATEWAY_SEND_FAILED",
  "PROVIDER_RUN_FAILED",
  "MACHINE_OFFLINE",
  "DOCKER_OFFLINE",
  "DATABASE_UNREACHABLE",
  "SENSOR_TIMEOUT",
  "INTERNAL",
  "IMAP_UNREACHABLE",
  "IMAP_NO_MAILBOX",
  "GMAIL_UNREACHABLE",
  "GOOGLE_REFUSED",
  "OAUTH_EXPIRED",
  "CALDAV_UNREACHABLE",
  "CALDAV_NO_CALENDAR",
  "MCP_UNAUTHORIZED",
  "MCP_UNREACHABLE",
  "MCP_OAUTH_FAILED",
  "MCP_NO_OAUTH",
  "NO_COMPUTER",
  "SECRET_NOT_FOUND",
  "BETA_PENDING",
  "BETA_ADAPTER_PENDING",
  "UNSUPPORTED_NETWORK",
  "GATEWAY_NOT_STARTED",
  "INVALID_GATEWAY_CONFIG",
  "GATEWAY_CHANNEL_UNAVAILABLE",
  "MATRIX_CONNECTION_FAILED",
  "INVALID_REQUEST",
] as const;

export type KnownHealthCode = (typeof knownHealthCodes)[number];

function isKnown(code: string): code is KnownHealthCode {
  return (knownHealthCodes as readonly string[]).includes(code);
}

/** One line about the code, for a list. */
export function shortCode(t: TFunction<"status">, code: string | null): string {
  if (code === null || code === "") return t("codes.none.short");
  if (isKnown(code)) return t(`codes.${code}.short`);
  return t("codes.unknown.short", { code });
}

/** What the code means and what to check, for the row's detail. */
export function explainCode(
  t: TFunction<"status">,
  code: string | null,
): string {
  if (code === null || code === "") return t("codes.none.text");
  if (isKnown(code)) return t(`codes.${code}.text`);
  return t("codes.unknown.text", { code });
}
