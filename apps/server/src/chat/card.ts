import { type Card, cardSchema } from "@felis/shared";
import type { Logger } from "pino";
import { createLogger } from "../logger.ts";
import { createSecretRegistry } from "../secret-registry.ts";

type Warn = Pick<Logger, "warn">;
let log: Warn | undefined;

/** The server's logger, for the cards it cannot read. */
export function logUnreadableCardsTo(logger: Warn | undefined): void {
  log = logger;
}

/**
 * Reads the card column, which only this server writes. A card it cannot read
 * (a kind from another version) shows as none rather than failing the page.
 */
export function readCard(stored: unknown): Card | null {
  if (stored === null) return null;
  const parsed = cardSchema.safeParse(stored);
  if (parsed.success) return parsed.data;
  log ??= createLogger({ registry: createSecretRegistry() });
  const kind =
    typeof stored === "object" &&
    "kind" in stored &&
    typeof stored.kind === "string"
      ? stored.kind.slice(0, 64)
      : undefined;
  log.warn(
    {
      kind,
      // Where and why only: a card's content stays out of the journal.
      issues: parsed.error.issues
        .slice(0, 5)
        .map((issue) => ({ path: issue.path.join("."), code: issue.code })),
    },
    "Stored card not readable: shown without it",
  );
  return null;
}
