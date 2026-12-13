import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { projectSession } from "../db/project-schema.ts";
import { channel, thread } from "../db/schema.ts";

/** The project's own conversation and the threads of its sessions, ended ones too. */
export function threadsOf(db: Database, projectId: string): string[] {
  const own = db
    .select({ id: thread.id })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(eq(channel.projectId, projectId))
    .all();
  const sessions = db
    .select({ id: projectSession.threadId })
    .from(projectSession)
    .where(eq(projectSession.projectId, projectId))
    .all();
  return [...new Set([...own, ...sessions].map((row) => row.id))];
}
