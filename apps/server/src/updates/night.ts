import { asc } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";

const firstHour = 2;
const lastHour = 5;

/** Whether it is the middle of the night where the first workspace lives. */
export function isNight(db: Database, now: Date): boolean {
  const first = db
    .select({ timezone: workspace.timezone })
    .from(workspace)
    .orderBy(asc(workspace.createdAt))
    .limit(1)
    .get();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: first?.timezone ?? "UTC",
    }).format(now),
  );
  return hour >= firstHour && hour < lastHour;
}
