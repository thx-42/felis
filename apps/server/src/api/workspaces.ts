import {
  createWorkspaceSchema,
  type Me,
  type Workspace,
  workspaceLookSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { workspace } from "../db/schema.ts";
import { userProfile } from "../profile/avatar.ts";
import {
  removeWorkspaceAvatar,
  saveWorkspaceAvatar,
} from "../profile/workspace-avatar.ts";
import { lendSpaceAccounts } from "../providers/lend.ts";
import { ensureSpace, insertWorkspace, sharedWorkspaces } from "../spaces.ts";
import { avatarLimit } from "./profile.ts";
import { requireMember, type SessionEnv } from "./session.ts";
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
    .post("/me/space", (context) =>
      context.json(ensureSpace(db, context.var.userId)),
    )
    .post("/workspaces", jsonBody(createWorkspaceSchema), (context) => {
      const { takeSpaceProviders, ...input } = context.req.valid("json");
      const { userId } = context.var;
      const created: Workspace = {
        id: newId(),
        ...input,
        cat: input.cat ?? null,
        avatarUrl: null,
      };
      db.transaction((tx) => insertWorkspace(tx, created, userId));
      if (takeSpaceProviders) lendSpaceAccounts(db, userId, created.id);
      return context.json(created, 201);
    })
    .put("/workspaces/:ws/look", jsonBody(workspaceLookSchema), async (c) => {
      const workspaceId = c.req.param("ws");
      requireMember(db, c.var.userId, workspaceId);
      db.update(workspace)
        .set(c.req.valid("json"))
        .where(eq(workspace.id, workspaceId))
        .run();
      await removeWorkspaceAvatar(db, dataDir, workspaceId);
      return c.json(me(db, c.var.userId));
    })
    .put("/workspaces/:ws/avatar", avatarLimit, async (context) => {
      const workspaceId = context.req.param("ws");
      requireMember(db, context.var.userId, workspaceId);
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
      requireMember(db, context.var.userId, workspaceId);
      return context.json(
        await removeWorkspaceAvatar(db, dataDir, workspaceId),
      );
    });
}
