import type { WebSearchProvider } from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { webSearchKey } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  type SearchEndpoints,
  searchEndpoints,
  searchWith,
  type WebResult,
} from "./search-providers.ts";

export type WebSearchDeps = {
  db: Database;
  vault: { resolve(workspaceId: string, ref: string): string };
  logger?: Pick<Logger, "warn"> | undefined;
  /** Local fakes in tests. */
  searchEndpoints?: SearchEndpoints | undefined;
};

type Attempt = { provider: WebSearchProvider; keyRef: string | undefined };

const timeoutMs = 25_000;

/** The workspace's keys in the order they were added, then Exa's free endpoint. */
function attemptsOf(deps: WebSearchDeps, workspaceId: string): Attempt[] {
  const rows = deps.db
    .select()
    .from(webSearchKey)
    .where(eq(webSearchKey.workspaceId, workspaceId))
    .orderBy(asc(webSearchKey.createdAt))
    .all();
  return [
    ...rows.map((row) => ({ provider: row.provider, keyRef: row.apiKeyRef })),
    { provider: "exa", keyRef: undefined },
  ];
}

export type WebSearchOutcome = {
  provider: WebSearchProvider;
  results: WebResult[];
};

/**
 * Searches with the first service that answers: a spent quota, a refused key
 * or a service down passes the search to the next one (D-275). The key is
 * opened only for its call, and no error text is passed on: it may hold it.
 */
export async function searchWeb(
  deps: WebSearchDeps,
  input: { workspaceId: string; query: string; signal?: AbortSignal },
): Promise<WebSearchOutcome> {
  const failed: WebSearchProvider[] = [];
  for (const attempt of attemptsOf(deps, input.workspaceId)) {
    const signals = [AbortSignal.timeout(timeoutMs)];
    if (input.signal) signals.push(input.signal);
    try {
      const results = await searchWith(
        attempt.provider,
        deps.searchEndpoints ?? searchEndpoints,
        {
          query: input.query,
          key:
            attempt.keyRef === undefined
              ? undefined
              : deps.vault.resolve(input.workspaceId, attempt.keyRef),
          signal: AbortSignal.any(signals),
        },
      );
      return { provider: attempt.provider, results };
    } catch (error) {
      if (input.signal?.aborted) throw error;
      failed.push(attempt.provider);
      // Never log the raw error message or URL: it may carry the API key.
      const reason =
        error instanceof AppError
          ? error.code
          : error instanceof Error
            ? error.name
            : "unknown";
      deps.logger?.warn(
        { provider: attempt.provider, reason, workspaceId: input.workspaceId },
        "Web search provider failed",
      );
    }
  }
  throw new AppError("WEB_SEARCH_FAILED", "runs:web.searchFailed", {
    params: { providers: failed.join(", ") },
  });
}
