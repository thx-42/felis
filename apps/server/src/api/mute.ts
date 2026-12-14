import { muteSchema, type RoomUnread } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { inChannel } from "../chat/access.ts";
import { isMuted, setMuted, unreadCount } from "../chat/unread.ts";
import type { Database } from "../db/database.ts";
import { channel, member, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/**
 * Unread of every room one reads, by workspace, projects' conversations
 * included (D-160); silenced rooms count for nothing.
 */
function roomUnread(db: Database, userId: string): RoomUnread {
  const workspaces: Record<string, number> = {};
  const mine = db.select().from(member).where(eq(member.userId, userId)).all();
  for (const me of mine) {
    workspaces[me.workspaceId] = 0;
    const rooms = db
      .select()
      .from(channel)
      .where(
        and(eq(channel.workspaceId, me.workspaceId), eq(channel.kind, "room")),
      )
      .all()
      .filter(
        (room) => inChannel(db, room, me.id) && !isMuted(db, room.id, me.id),
      );
    for (const room of rooms) {
      const threads = db
        .select({ id: thread.id })
        .from(thread)
        .where(
          and(
            eq(thread.channelId, room.id),
            eq(thread.temporary, false),
            // An artifact's conversation is read on the artifact (D-245).
            eq(thread.forArtifact, false),
          ),
        )
        .all();
      for (const entry of threads) {
        workspaces[me.workspaceId] =
          (workspaces[me.workspaceId] ?? 0) + unreadCount(db, entry.id, me.id);
      }
    }
  }
  return { workspaces };
}

export function muteRoutes(
  db: Database,
  notify: (workspaceId: string) => void,
) {
  return new Hono<SessionEnv>()
    .get("/me/room-unread", (context) =>
      context.json(roomUnread(db, context.var.userId)),
    )
    .post("/channels/:id/mute", jsonBody(muteSchema), (context) => {
      const found = db
        .select()
        .from(channel)
        .where(eq(channel.id, context.req.param("id")))
        .get();
      if (!found)
        throw new AppError("NOT_FOUND", "chat:errors.channelNotFound");
      const me = requireMember(db, context.var.userId, found.workspaceId);
      const { muted } = context.req.valid("json");
      setMuted(db, found.id, me.id, muted);
      notify(found.workspaceId);
      return context.body(null, 204);
    });
}
