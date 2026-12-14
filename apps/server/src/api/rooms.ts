import {
  createRoomCategorySchema,
  createRoomSchema,
  editRoomSchema,
  moveRoomCategorySchema,
  moveRoomSchema,
  renameSchema,
  roomSettingsSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import {
  createRoomCategory,
  deleteRoomCategory,
  moveRoomCategory,
  renameRoomCategory,
} from "../chat/room-categories.ts";
import { roomSettings, saveRoomSettings } from "../chat/room-settings.ts";
import { createRoom, deleteRoom, editRoom, moveRoom } from "../chat/rooms.ts";
import type { Database } from "../db/database.ts";
import type { RunService } from "../runs/service.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** Answers a change, and wakes the workspace's readers. */
function changed(
  context: Context<SessionEnv>,
  runs: RunService,
  workspaceId: string,
) {
  runs.signals.notify(workspaceId);
  return context.body(null, 204);
}

function roomOnlyRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .post("/workspaces/:ws/rooms", jsonBody(createRoomSchema), (context) => {
      const workspaceId = context.req.param("ws");
      const { userId } = context.var;
      const input = context.req.valid("json");
      const created = createRoom(db, userId, workspaceId, input);
      runs.signals.notify(workspaceId);
      return context.json(created, 201);
    })
    .patch("/rooms/:id", jsonBody(editRoomSchema), (context) => {
      const edit = context.req.valid("json");
      const id = context.req.param("id");
      return changed(context, runs, editRoom(db, context.var.userId, id, edit));
    })
    .post("/rooms/:id/move", jsonBody(moveRoomSchema), (context) => {
      const move = context.req.valid("json");
      const id = context.req.param("id");
      return changed(context, runs, moveRoom(db, context.var.userId, id, move));
    })
    .get("/rooms/:id/settings", (context) =>
      context.json(
        roomSettings(db, context.var.userId, context.req.param("id")),
      ),
    )
    .put("/rooms/:id/settings", jsonBody(roomSettingsSchema), (context) => {
      const id = context.req.param("id");
      const { userId } = context.var;
      const input = context.req.valid("json");
      return changed(context, runs, saveRoomSettings(db, userId, id, input));
    })
    .delete("/rooms/:id", async (context) => {
      const id = context.req.param("id");
      const workspaceId = await deleteRoom(db, runs, context.var.userId, id);
      return changed(context, runs, workspaceId);
    });
}

function categoryRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .post(
      "/workspaces/:ws/room-categories",
      jsonBody(createRoomCategorySchema),
      (context) => {
        const workspaceId = context.req.param("ws");
        requireMember(db, context.var.userId, workspaceId);
        const input = context.req.valid("json");
        const created = createRoomCategory(
          db,
          context.var.userId,
          workspaceId,
          input,
        );
        runs.signals.notify(workspaceId);
        return context.json(created, 201);
      },
    )
    .patch("/room-categories/:id", jsonBody(renameSchema), (context) => {
      const { name } = context.req.valid("json");
      const id = context.req.param("id");
      const { userId } = context.var;
      return changed(context, runs, renameRoomCategory(db, userId, id, name));
    })
    .post(
      "/room-categories/:id/move",
      jsonBody(moveRoomCategorySchema),
      (context) => {
        const { beforeId } = context.req.valid("json");
        const id = context.req.param("id");
        const { userId } = context.var;
        const workspaceId = moveRoomCategory(db, userId, id, beforeId);
        return changed(context, runs, workspaceId);
      },
    )
    .delete("/room-categories/:id", (context) => {
      const id = context.req.param("id");
      const { userId } = context.var;
      return changed(context, runs, deleteRoomCategory(db, userId, id));
    });
}

export function roomRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .route("/", roomOnlyRoutes(db, runs))
    .route("/", categoryRoutes(db, runs));
}
