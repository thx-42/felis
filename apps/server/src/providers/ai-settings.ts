import { type AiSettings, aiSettingsSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workspaceAi } from "../db/schema.ts";

/** What a space decided of its accounts; the defaults until it did. */
export function aiSettingsOf(db: Database, workspaceId: string): AiSettings {
  const row = db
    .select({ settings: workspaceAi.settings })
    .from(workspaceAi)
    .where(eq(workspaceAi.workspaceId, workspaceId))
    .get();
  return aiSettingsSchema.parse(row?.settings ?? {});
}

export function saveAiSettings(
  db: Database,
  workspaceId: string,
  settings: AiSettings,
): void {
  db.insert(workspaceAi)
    .values({ workspaceId, settings })
    .onConflictDoUpdate({ target: workspaceAi.workspaceId, set: { settings } })
    .run();
}
