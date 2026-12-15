import {
  createGroupSchema,
  setPlaceSchema,
  updateGroupSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { readOrg } from "../org/org-store.ts";
import {
  type Actor,
  createTeam,
  deleteRole,
  placeAgent,
  updateTeam,
} from "../roles/role-store.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/**
 * A workspace's org chart: where each agent stands, its teams (D-131). A team
 * is a role, so whoever manages roles arranges it, under the same rules
 * (D-244); every answer is the whole chart.
 */
export function orgRoutes(db: Database) {
  const base = "/workspaces/:workspaceId/org";
  const actorOf = (context: Context<SessionEnv>): Actor => {
    const workspaceId = context.req.param("workspaceId");
    if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
    const { id } = requireMember(db, context.var.userId, workspaceId);
    return { db, workspaceId, memberId: id };
  };
  return new Hono<SessionEnv>()
    .get(base, (context) =>
      context.json(readOrg(db, actorOf(context).workspaceId)),
    )
    .put(`${base}/places/:memberId`, jsonBody(setPlaceSchema), (context) => {
      const actor = actorOf(context);
      const input = context.req.valid("json");
      placeAgent(actor, context.req.param("memberId"), input);
      return context.json(readOrg(db, actor.workspaceId));
    })
    .post(`${base}/groups`, jsonBody(createGroupSchema), (context) => {
      const actor = actorOf(context);
      createTeam(actor, context.req.valid("json"));
      return context.json(readOrg(db, actor.workspaceId), 201);
    })
    .patch(
      `${base}/groups/:groupId`,
      jsonBody(updateGroupSchema),
      (context) => {
        const actor = actorOf(context);
        const input = context.req.valid("json");
        updateTeam(actor, context.req.param("groupId"), input);
        return context.json(readOrg(db, actor.workspaceId));
      },
    )
    .delete(`${base}/groups/:groupId`, (context) => {
      const actor = actorOf(context);
      deleteRole(actor, context.req.param("groupId"));
      return context.json(readOrg(db, actor.workspaceId));
    });
}
