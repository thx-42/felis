import { rm } from "node:fs/promises";
import { and, eq, inArray } from "drizzle-orm";
import { eraseThread } from "../chat/temporary.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  channel,
  handle,
  member,
  memory,
  thread,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { libraryRoot } from "../library/note-file.ts";
import type { RunService } from "../runs/service.ts";
import { readAgentFile } from "./agent-store.ts";
import { loadAgentToChange } from "./create-agent.ts";
import { forgetInstructions } from "./instruction-versions.ts";

/** Its private conversations. A room it led stays, leaderless: it is the workspace's. */
function channelsOf(db: Database, memberIds: string[]): string[] {
  return db
    .select({ id: channel.id })
    .from(channel)
    .where(
      and(
        inArray(channel.principalAgentMemberId, memberIds),
        eq(channel.kind, "dm"),
      ),
    )
    .all()
    .map((row) => row.id);
}

/** Erases an agent and everything that only existed because of it. */
function erase(
  db: Database,
  row: { id: string; handle: string },
  memberIds: string[],
  channelIds: string[],
): void {
  db.transaction((tx) => {
    tx.delete(channel).where(inArray(channel.id, channelIds)).run();
    // A room where people spoke stays, without anyone to lead it.
    tx.update(channel)
      .set({ principalAgentMemberId: null })
      .where(inArray(channel.principalAgentMemberId, memberIds))
      .run();
    tx.delete(memory).where(inArray(memory.authorMemberId, memberIds)).run();
    tx.delete(member).where(inArray(member.id, memberIds)).run();
    tx.delete(agent).where(eq(agent.id, row.id)).run();
    tx.delete(handle).where(eq(handle.handle, row.handle)).run();
  });
}

/**
 * Gives up a birth: the agent that has no identity yet leaves no trace. Once
 * born, an agent is retired instead, and keeps its messages.
 */
export async function discardNewborn(
  db: Database,
  runs: RunService,
  userId: string,
  agentId: string,
  dataDir?: string,
): Promise<void> {
  const row = loadAgentToChange(db, userId, agentId);
  const file = await readAgentFile(row.filePath);
  if (!file.header.nascent) {
    throw new AppError("ALREADY_BORN", "agents:errors.alreadyBorn");
  }
  const memberIds = db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.agentId, agentId))
    .all()
    .map((entry) => entry.id);
  const channelIds = channelsOf(db, memberIds);
  const threads = db
    .select({ id: thread.id })
    .from(thread)
    .where(inArray(thread.channelId, channelIds))
    .all();
  for (const { id } of threads) await eraseThread(db, runs, id);
  erase(db, row, memberIds, channelIds);
  await rm(row.filePath, { force: true });
  await forgetInstructions(row.filePath);
  if (dataDir) {
    await rm(libraryRoot(dataDir, { kind: "agent", id: row.id }), {
      recursive: true,
      force: true,
    });
  }
}
