import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { workspace } from "./schema.ts";

/**
 * A workspace's key for one web search service (D-275). Without any, agents
 * search through Exa's free endpoint; the value stays in the vault.
 */
export const webSearchKey = sqliteTable(
  "web_search_key",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    provider: text("provider", {
      enum: ["exa", "tavily", "firecrawl", "parallel", "tinyfish"],
    }).notNull(),
    /** A `{{vault:name}}` reference in the workspace's vault. */
    apiKeyRef: text("api_key_ref").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("web_search_key_workspace_provider_unique").on(
      t.workspaceId,
      t.provider,
    ),
  ],
);
