import {
  createWorkspaceSchema,
  type Me,
  openSpaceSchema,
  workspaceIdentitySchema,
  workspaceLookSchema,
  workspaceOrderSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";
import { retimeRecurring } from "../proactive/recurring-schedules.ts";
import { userProfile } from "../profile/avatar.ts";
import {
  removeWorkspaceAvatar,
  saveWorkspaceAvatar,
} from "../profile/workspace-avatar.ts";
import { requireRight } from "../roles/role-guard.ts";
import {
  createSharedWorkspace,
  ensureSpace,
  orderWorkspaces,
  sharedWorkspaces,
} from "../spaces.ts";
import { avatarLimit } from "./profile.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

function me(db: Database, userId: string): Me {
  return {
    user: userProfile(db, userId),
    workspaces: sharedWorkspaces(db, userId),
  };
}

export function workspaceRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .get("/me", (context) => context.json(me(db, context.var.userId)))
    .put("/me/workspace-order", jsonBody(workspaceOrderSchema), (context) => {
      const { workspaceIds } = context.req.valid("json");
      orderWorkspaces(db, context.var.userId, workspaceIds);
      return context.json(me(db, context.var.userId));
    })
    .post("/me/space", jsonBody(openSpaceSchema), (context) => {
      const { timezone } = context.req.valid("json");
      return context.json(ensureSpace(db, context.var.userId, timezone));
    })
    .post("/workspaces", jsonBody(createWorkspaceSchema), (context) => {
      const { takeSpaceProviders, ...input } = context.req.valid("json");
      const created = createSharedWorkspace(
        db,
        context.var.userId,
        input,
        takeSpaceProviders === true,
      );
      return context.json(created, 201);
    })
    .put("/workspaces/:ws/look", jsonBody(workspaceLookSchema), async (c) => {
      const workspaceId = c.req.param("ws");
      requireRight(db, c.var.userId, workspaceId, "workspace");
      db.update(workspace)
        .set(c.req.valid("json"))
        .where(eq(workspace.id, workspaceId))
        .run();
      await removeWorkspaceAvatar(db, dataDir, workspaceId);
      return c.json(me(db, c.var.userId));
    })
    .patch("/workspaces/:ws", jsonBody(workspaceIdentitySchema), (context) => {
      const workspaceId = context.req.param("ws");
      requireRight(db, context.var.userId, workspaceId, "workspace");
      const identity = context.req.valid("json");
      db.transaction(() => {
        db.update(workspace)
          .set(identity)
          .where(eq(workspace.id, workspaceId))
          .run();
        // Timed workflows and visits keep their local hour in the new zone.
        retimeRecurring(db, workspaceId, identity.timezone, new Date());
      });
      return context.json(me(db, context.var.userId));
    })
    .put("/workspaces/:ws/avatar", avatarLimit, async (context) => {
      const workspaceId = context.req.param("ws");
      requireRight(db, context.var.userId, workspaceId, "workspace");
      const bytes = new Uint8Array(await context.req.arrayBuffer());
      return context.json(
        await saveWorkspaceAvatar(
          db,
          dataDir,
          workspaceId,
          context.req.header("content-type") ?? "",
          bytes,
        ),
      );
    })
    .delete("/workspaces/:ws/avatar", async (context) => {
      const workspaceId = context.req.param("ws");
      requireRight(db, context.var.userId, workspaceId, "workspace");
      return context.json(
        await removeWorkspaceAvatar(db, dataDir, workspaceId),
      );
    });
}
