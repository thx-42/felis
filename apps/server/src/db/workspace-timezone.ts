import { eq } from "drizzle-orm";
import type { Database } from "./database.ts";
import { workspace } from "./schema.ts";

/** The time zone a workspace reads its clocks in; UTC if it has none. */
export function workspaceTimezone(
  db: Pick<Database, "select">,
  workspaceId: string,
): string {
  const row = db
    .select({ timezone: workspace.timezone })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .get();
  return row?.timezone ?? "UTC";
}

/** The day it is in a workspace, as YYYY-MM-DD. */
export function workspaceToday(
  db: Pick<Database, "select">,
  workspaceId: string,
): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: workspaceTimezone(db, workspaceId),
  }).format(new Date());
}
