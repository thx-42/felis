import type { Locale } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { isRoom } from "./room-kind.ts";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The room every workspace starts with; an agent leads it once there is one. */
export function createGeneralRoom(
  tx: Transaction,
  input: { workspaceId: string; locale: Locale; memberId: string },
): void {
  const { workspaceId, locale, memberId } = input;
  const channelId = newId();
  tx.insert(channel)
    .values({
      id: channelId,
      workspaceId,
      kind: "room",
      name: translate(locale, "agents:defaults.roomName"),
    })
    .run();
  tx.insert(thread)
    .values({
      id: newId(),
      channelId,
      title: translate(locale, "agents:defaults.welcomeThread"),
      isMain: true,
      createdByMemberId: memberId,
      createdAt: new Date(),
    })
    .run();
}

/**
 * Hands the leaderless room to a first agent. Returns the room only when it
 * is still silent, where the agent introduces itself.
 */
export function leadSilentRoom(
  tx: Transaction,
  workspaceId: string,
  agentMemberId: string,
): { channelId: string; threadId: string } | undefined {
  const room = tx
    .select({ channelId: channel.id, threadId: thread.id })
    .from(channel)
    .innerJoin(
      thread,
      and(eq(thread.channelId, channel.id), eq(thread.isMain, true)),
    )
    .where(
      and(
        eq(channel.workspaceId, workspaceId),
        isNull(channel.principalAgentMemberId),
        isNull(channel.principalGroupId),
        isRoom(),
      ),
    )
    .get();
  if (!room) return undefined;
  // The agent leads the room even if people already wrote in it; it only
  // introduces itself in a room that is still silent.
  tx.update(channel)
    .set({ principalAgentMemberId: agentMemberId })
    .where(eq(channel.id, room.channelId))
    .run();
  const spoken = tx
    .select({ id: message.id })
    .from(message)
    .where(eq(message.threadId, room.threadId))
    .get();
  return spoken ? undefined : room;
}
