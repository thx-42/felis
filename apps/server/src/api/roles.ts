import {
  createRoleSchema,
  moveRoleSchema,
  updateRoleSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "../roles/role-book.ts";
import {
  type Actor,
  createRole,
  deleteRole,
  giveRole,
  moveRole,
  takeRole,
  updateRole,
} from "../roles/role-store.ts";
import type { RunService } from "../runs/service.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/**
 * A workspace's roles, common to humans and agents (D-244). Anyone there reads
 * them; what each changes, the rules say. Every answer is the whole book.
 */
export function roleRoutes(db: Database, runs: RunService) {
  const base = "/workspaces/:ws/roles";
  const param = (context: Context<SessionEnv>, name: string) => {
    const value = context.req.param(name);
    if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
    return value;
  };
  const actorOf = (context: Context<SessionEnv>): Actor => {
    const workspaceId = param(context, "ws");
    const { id } = requireMember(db, context.var.userId, workspaceId);
    return { db, workspaceId, memberId: id };
  };
  const answer = (context: Context<SessionEnv>, workspaceId: string) => {
    // A role opens rooms and gives rights: everyone's lists may have moved.
    runs.signals.notify(workspaceId);
    return context.json(readRoleBook(db, workspaceId));
  };
  return new Hono<SessionEnv>()
    .get(base, (context) =>
      context.json(readRoleBook(db, actorOf(context).workspaceId)),
    )
    .post(base, jsonBody(createRoleSchema), (context) => {
      const actor = actorOf(context);
      createRole(actor, context.req.valid("json"));
      return answer(context, actor.workspaceId);
    })
    .patch(`${base}/:id`, jsonBody(updateRoleSchema), (context) => {
      const actor = actorOf(context);
      updateRole(actor, param(context, "id"), context.req.valid("json"));
      return answer(context, actor.workspaceId);
    })
    .post(`${base}/:id/move`, jsonBody(moveRoleSchema), (context) => {
      const actor = actorOf(context);
      moveRole(actor, param(context, "id"), context.req.valid("json"));
      return answer(context, actor.workspaceId);
    })
    .delete(`${base}/:id`, (context) => {
      const actor = actorOf(context);
      deleteRole(actor, param(context, "id"));
      return answer(context, actor.workspaceId);
    })
    .put(`${base}/:id/members/:memberId`, (context) => {
      const actor = actorOf(context);
      giveRole(actor, param(context, "memberId"), param(context, "id"));
      return answer(context, actor.workspaceId);
    })
    .delete(`${base}/:id/members/:memberId`, (context) => {
      const actor = actorOf(context);
      takeRole(actor, param(context, "memberId"), param(context, "id"));
      return answer(context, actor.workspaceId);
    });
}
