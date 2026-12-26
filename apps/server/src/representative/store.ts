import type {
  Representative,
  RepresentLevel,
  SetRepresentative,
} from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "../db/database.ts";
import {
  agent,
  member,
  representative,
  representativePlace,
  workspace,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { toAvatarUrl } from "../profile/avatar.ts";

/** The agent that stands for this human, while it is theirs and not retired. */
export function representativeOf(db: Database, userId: string) {
  return db
    .select({
      agentId: representative.agentId,
      rhythm: representative.rhythm,
      alerts: representative.alerts,
      answersAgents: representative.answersAgents,
      accepts: representative.accepts,
      computers: representative.computers,
      homeWorkspaceId: agent.workspaceId,
    })
    .from(representative)
    .innerJoin(
      agent,
      and(
        eq(agent.id, representative.agentId),
        eq(agent.ownerUserId, representative.userId),
        isNull(agent.retiredAt),
      ),
    )
    .where(eq(representative.userId, userId))
    .get();
}

const seat = alias(member, "seat");

/**
 * The workspaces it follows for its owner: only those where both still sit.
 * Each comes with their two members there.
 */
export function followedPlaces(db: Database) {
  return db
    .select({
      userId: representative.userId,
      rhythm: representative.rhythm,
      alerts: representative.alerts,
      answersAgents: representative.answersAgents,
      accepts: representative.accepts,
      workspaceId: representativePlace.workspaceId,
      level: representativePlace.level,
      readThrough: representativePlace.readThrough,
      readAt: representativePlace.readAt,
      timezone: workspace.timezone,
      ownerMemberId: member.id,
      agentMemberId: seat.id,
    })
    .from(representative)
    .innerJoin(
      agent,
      and(
        eq(agent.id, representative.agentId),
        eq(agent.ownerUserId, representative.userId),
        isNull(agent.retiredAt),
      ),
    )
    .innerJoin(
      representativePlace,
      eq(representativePlace.userId, representative.userId),
    )
    .innerJoin(workspace, eq(workspace.id, representativePlace.workspaceId))
    .innerJoin(
      member,
      and(
        eq(member.workspaceId, workspace.id),
        eq(member.userId, representative.userId),
      ),
    )
    .innerJoin(
      seat,
      and(eq(seat.workspaceId, workspace.id), eq(seat.agentId, agent.id)),
    )
    .orderBy(asc(workspace.id))
    .all();
}

export type FollowedPlace = ReturnType<typeof followedPlaces>[number];

/** The human's workspaces, with what is chosen for each. */
export function placesOfUser(db: Database, userId: string) {
  return db
    .select({
      workspaceId: workspace.id,
      name: workspace.name,
      icon: workspace.icon,
      color: workspace.color,
      cat: workspace.cat,
      image: workspace.image,
      level: representativePlace.level,
      readAt: representativePlace.readAt,
    })
    .from(member)
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .leftJoin(
      representativePlace,
      and(
        eq(representativePlace.workspaceId, workspace.id),
        eq(representativePlace.userId, userId),
      ),
    )
    .where(eq(member.userId, userId))
    .orderBy(asc(workspace.id))
    .all()
    .map(({ image, level, ...place }) => ({
      ...place,
      avatarUrl: toAvatarUrl(image),
      level: level ?? ("none" as const),
    }));
}

export function readRepresentative(
  db: Database,
  userId: string,
): Representative {
  const found = representativeOf(db, userId);
  return {
    agentId: found?.agentId ?? null,
    rhythm: found?.rhythm ?? "live",
    alerts: found?.alerts ?? true,
    answersAgents: found?.answersAgents ?? true,
    accepts: found?.accepts ?? false,
    computers: found?.computers ?? false,
    places: placesOfUser(db, userId).map(({ readAt: _, ...place }) => place),
  };
}

/**
 * Chosen by its owner alone: no agent tool leads here. The first time, it
 * reports on every workspace they are in today; one joined later is left alone.
 */
export function setRepresentative(
  db: Database,
  userId: string,
  { agentId, rhythm, ...switches }: SetRepresentative,
): void {
  if (agentId === null) {
    db.delete(representative).where(eq(representative.userId, userId)).run();
    return;
  }
  const own = db
    .select({ id: agent.id })
    .from(agent)
    .where(
      and(
        eq(agent.id, agentId),
        eq(agent.ownerUserId, userId),
        isNull(agent.retiredAt),
      ),
    )
    .get();
  if (!own) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  db.transaction((tx) => {
    const chosen = tx
      .select({ id: representativePlace.workspaceId })
      .from(representativePlace)
      .where(eq(representativePlace.userId, userId))
      .get();
    tx.insert(representative)
      .values({ userId, agentId, rhythm: rhythm ?? "live", ...switches })
      .onConflictDoUpdate({
        target: representative.userId,
        set: {
          agentId,
          ...(rhythm && { rhythm }),
          ...switches,
        },
      })
      .run();
    if (chosen) return;
    const places = tx
      .select({ workspaceId: member.workspaceId })
      .from(member)
      .where(eq(member.userId, userId))
      .all();
    for (const { workspaceId } of places) {
      tx.insert(representativePlace)
        .values({ userId, workspaceId, level: "report" })
        .run();
    }
  });
}

/** What it does in one workspace of its owner. */
export function setRepresentLevel(
  db: Database,
  userId: string,
  workspaceId: string,
  level: RepresentLevel,
): void {
  const place = and(
    eq(representativePlace.userId, userId),
    eq(representativePlace.workspaceId, workspaceId),
  );
  if (level === "none") {
    db.delete(representativePlace).where(place).run();
    return;
  }
  db.insert(representativePlace)
    .values({ userId, workspaceId, level })
    .onConflictDoUpdate({
      target: [representativePlace.userId, representativePlace.workspaceId],
      set: { level },
    })
    .run();
}
