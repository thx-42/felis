import { asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member, workspace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { toAvatarUrl } from "../profile/avatar.ts";

/** Where a personal agent is, and where it may use its tools; home first. */
export function placesOf(db: Database, agentId: string) {
  return db
    .select({
      id: workspace.id,
      name: workspace.name,
      icon: workspace.icon,
      color: workspace.color,
      cat: workspace.cat,
      image: workspace.image,
      homeId: agent.workspaceId,
      worksIn: agent.worksIn,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .innerJoin(workspace, eq(workspace.id, member.workspaceId))
    .where(eq(member.agentId, agentId))
    .orderBy(asc(workspace.id))
    .all()
    .map(({ homeId, worksIn, image, ...place }) => {
      const home = place.id === homeId;
      return {
        ...place,
        avatarUrl: toAvatarUrl(image),
        home,
        allowed: home || (worksIn?.includes(place.id) ?? false),
      };
    })
    .sort((a, b) => Number(b.home) - Number(a.home));
}

/**
 * Its owner chooses where else it may use its tools and computers. A change
 * of its power zone: no agent tool leads here.
 */
export function setWorksIn(
  db: Database,
  agentId: string,
  workspaceIds: readonly string[],
): void {
  const places = placesOf(db, agentId);
  const wanted = new Set(workspaceIds);
  if ([...wanted].some((id) => !places.some((place) => place.id === id))) {
    throw new AppError("NOT_FOUND", "api:errors.workspaceNotFound");
  }
  const worksIn = places
    .filter((place) => !place.home && wanted.has(place.id))
    .map((place) => place.id);
  db.update(agent).set({ worksIn }).where(eq(agent.id, agentId)).run();
}
