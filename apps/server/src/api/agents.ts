import {
  type AgentDetail,
  type AgentSummary,
  applyIdleReviewSchema,
  createAgentSchema,
  type Sidebar,
  type SidebarRoom,
  updateAgentSchema,
} from "@felis/shared";
import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { readAgentFile } from "../agents/agent-store.ts";
import { applyIdleReview } from "../agents/apply-idle-review.ts";
import {
  createAgent,
  loadAgentForUser,
  updateAgent,
} from "../agents/create-agent.ts";
import { removeAgent } from "../agents/remove-agent.ts";
import { placesOf } from "../agents/work-places.ts";
import { inChannel, readsThread } from "../chat/access.ts";
import { lastPreview } from "../chat/preview.ts";
import { listRoomCategories } from "../chat/room-categories.ts";
import { isRoom } from "../chat/room-kind.ts";
import { roomAnswerer, roomMemberIds } from "../chat/room-members.ts";
import { roomPeople } from "../chat/room-people.ts";
import { isMuted, unreadCount } from "../chat/unread.ts";
import type { Database } from "../db/database.ts";
import { agent, channel, member, run, thread, user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { toAvatarUrl } from "../profile/avatar.ts";
import { requireRight } from "../roles/role-guard.ts";
import type { RunService } from "../runs/service.ts";
import { workingIn } from "../runs/working.ts";
import { personalAgentRoutes } from "./personal-agents.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { memberRows, sinceOf } from "./sidebar-members.ts";
import { jsonBody } from "./validate.ts";

/** Agent member id → when it joined, and whether one of its runs is going on. */
function agentMembers(db: Database) {
  const busy = new Set(
    db
      .selectDistinct({ id: run.agentMemberId })
      .from(run)
      .where(eq(run.status, "running"))
      .all()
      .map((row) => row.id),
  );
  const rows = db
    .select({
      id: member.id,
      agentId: member.agentId,
      at: member.joinedAt,
      away: sql<number>`${member.workspaceId} <> ${agent.workspaceId}`,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(isNotNull(member.agentId))
    .all()
    // A personal agent has a seat per workspace; at home comes first.
    .sort((a, b) => Number(a.away) - Number(b.away));
  const found = new Map<string | null, { at: Date | null; busy: boolean }>();
  for (const row of rows) {
    const known = found.get(row.agentId);
    found.set(row.agentId, {
      at: known ? known.at : row.at,
      busy: (known?.busy ?? false) || busy.has(row.id),
    });
  }
  return found;
}

async function listAgents(
  db: Database,
  userId: string,
): Promise<AgentSummary[]> {
  const members = agentMembers(db);
  const rows = db
    .select({
      id: agent.id,
      workspaceId: agent.workspaceId,
      filePath: agent.filePath,
      ownerUserId: agent.ownerUserId,
      answersOthers: agent.answersOthers,
      banner: agent.banner,
    })
    .from(agent)
    .innerJoin(
      member,
      and(eq(member.workspaceId, agent.workspaceId), eq(member.userId, userId)),
    )
    .where(
      and(
        isNull(agent.retiredAt),
        or(isNull(agent.ownerUserId), eq(agent.ownerUserId, userId)),
      ),
    )
    .orderBy(asc(agent.id))
    .all();
  return Promise.all(
    rows.map(async (row) => {
      const file = await readAgentFile(row.filePath);
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        handle: file.header.handle,
        name: file.header.name,
        title: file.header.title ?? "",
        description: file.header.description,
        appearance: file.header.appearance,
        bannerUrl: toAvatarUrl(row.banner),
        ...(file.header.nascent && { nascent: true }),
        provider: file.header.provider,
        model: file.header.model,
        busy: members.get(row.id)?.busy ?? false,
        ...(row.ownerUserId && {
          personal: true,
          answersOthers: row.answersOthers,
        }),
        ...sinceOf(members.get(row.id)?.at ?? null),
      };
    }),
  );
}

function roomRows(
  db: Database,
  workspaceId: string,
  reader: string,
): SidebarRoom[] {
  return db
    .select()
    .from(channel)
    .where(and(eq(channel.workspaceId, workspaceId), isRoom()))
    .orderBy(asc(channel.position), asc(channel.id))
    .all()
    .filter((room) => inChannel(db, room, reader))
    .map((room) => {
      const threads = db
        .select()
        .from(thread)
        .where(eq(thread.channelId, room.id))
        .orderBy(asc(thread.createdAt), asc(thread.id))
        .all()
        .filter((entry) =>
          readsThread(db, { channel: room, thread: entry }, reader),
        );
      const main = threads.find((entry) => entry.isMain);
      if (!main) {
        throw new AppError("ROOM_INVALID", "api:errors.roomWithoutThread");
      }
      return {
        id: room.id,
        name: room.name,
        description: room.description,
        mainThreadId: main.id,
        ...lastPreview(db, main.id),
        memberIds: room.restricted ? roomMemberIds(db, room.id) : null,
        ...roomPeople(db, room, reader),
        principalAgentMemberId: roomAnswerer(db, room),
        categoryId: room.categoryId,
        threads: threads
          // An artifact's conversation is read on the artifact (D-245).
          .filter((entry) => !entry.isMain && !entry.forArtifact)
          .map(({ id, title, temporary }) => ({
            id,
            title,
            ...(temporary && { temporary }),
            unread: temporary ? 0 : unreadCount(db, id, reader),
            working: workingIn(db, id),
          })),
        muted: isMuted(db, room.id, reader),
        unread: unreadCount(db, main.id, reader),
        working: [
          ...new Set(threads.flatMap((entry) => workingIn(db, entry.id))),
        ],
      };
    });
}

async function sidebar(
  db: Database,
  workspaceId: string,
  reader: string,
): Promise<Sidebar> {
  return {
    categories: listRoomCategories(db, workspaceId),
    rooms: roomRows(db, workspaceId, reader),
    members: await memberRows(db, workspaceId, reader),
  };
}

export async function agentDetail(
  db: Database,
  userId: string,
  agentId: string,
): Promise<AgentDetail> {
  const row = loadAgentForUser(db, userId, agentId);
  const personal = db
    .select({
      owner: agent.ownerUserId,
      answersOthers: agent.answersOthers,
      handle: user.handle,
      name: user.name,
    })
    .from(agent)
    .innerJoin(user, eq(user.id, agent.ownerUserId))
    .where(eq(agent.id, row.id))
    .get();
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    file: await readAgentFile(row.filePath),
    ...(personal?.handle &&
      personal.name && {
        personal: {
          owner: { handle: personal.handle, name: personal.name },
          answersOthers: personal.answersOthers ?? true,
          places: placesOf(db, row.id),
        },
      }),
  };
}

export function agentRoutes(db: Database, dataDir: string, runs: RunService) {
  return new Hono<SessionEnv>()
    .route("/", personalAgentRoutes(db))
    .get("/agents", async (context) =>
      context.json({
        agents: await listAgents(db, context.var.userId),
      }),
    )
    .get("/agents/:id", async (context) =>
      context.json(
        await agentDetail(db, context.var.userId, context.req.param("id")),
      ),
    )
    .put("/agents/:id", jsonBody(updateAgentSchema), async (context) =>
      context.json(
        await updateAgent(
          db,
          context.var.userId,
          context.req.param("id"),
          context.req.valid("json"),
        ),
      ),
    )
    .post(
      "/agents/:id/idle-review",
      jsonBody(applyIdleReviewSchema),
      async (context) => {
        const detail = await applyIdleReview(
          db,
          context.var.userId,
          context.req.param("id"),
          context.req.valid("json"),
        );
        runs.signals.notify(detail.workspaceId);
        return context.json(detail);
      },
    )
    .delete("/agents/:id", async (context) => {
      await removeAgent(
        { db, dataDir, runs },
        context.var.userId,
        context.req.param("id"),
      );
      return context.body(null, 204);
    })
    .post(
      "/workspaces/:ws/agents",
      jsonBody(createAgentSchema),
      async (context) => {
        const workspaceId = context.req.param("ws");
        const { personal, ...input } = context.req.valid("json");
        // One's own agent is one's own business; the workspace's ask a right.
        if (personal) requireMember(db, context.var.userId, workspaceId);
        else requireRight(db, context.var.userId, workspaceId, "agents");
        const created = await createAgent(db, dataDir, workspaceId, {
          ...input,
          ...(personal && { ownerUserId: context.var.userId }),
        });
        // The first agent opens #general by introducing itself.
        if (created.threadId) runs.respond(created.threadId);
        return context.json(created, 201);
      },
    )
    .get("/workspaces/:ws/sidebar", async (context) => {
      const workspaceId = context.req.param("ws");
      const reader = requireMember(db, context.var.userId, workspaceId);
      return context.json(await sidebar(db, workspaceId, reader.id));
    });
}
