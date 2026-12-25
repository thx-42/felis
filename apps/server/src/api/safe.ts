import {
  safeChoicesSchema,
  safeContentsSchema,
  safeItemDetailSchema,
  safeMembersSchema,
  saveSafeItemSchema,
  saveSharedSafeSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { safeChoices } from "../safe/choices.ts";
import type { ItemCrypto } from "../safe/fields.ts";
import {
  deleteItem,
  itemDetail,
  itemSummary,
  itemsIn,
  requireItem,
  saveItem,
  usesOf,
} from "../safe/items.ts";
import { ensureSafes, safeView, visibleSafes } from "../safe/safes.ts";
import {
  createSharedSafe,
  deleteSharedSafe,
  safeMembers,
  setSafeMembers,
} from "../safe/shared-safes.ts";
import type { Unlocks } from "../safe/unlocks.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type SafeContext = Context<SessionEnv>;

function whoOf(db: Database, context: SafeContext) {
  const workspaceId = context.req.param("ws");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const found = requireMember(db, context.var.userId, workspaceId);
  return { workspaceId, userId: context.var.userId, memberId: found.id };
}

const param = (context: SafeContext, name: string) =>
  context.req.param(name) ?? "";

/** Every route of the vault space needs it open, and keeps it open. */
function requireUnlocked(unlocks: Unlocks) {
  return createMiddleware<SessionEnv>(async (context, next) => {
    if (!unlocks.touch(context.var.sessionId)) {
      throw new AppError("SAFE_LOCKED", "api:errors.safeLocked");
    }
    await next();
  });
}

/** The vault space (D-097): vaults and items. */
function itemRoutes(db: Database, crypto: ItemCrypto) {
  const deps = { db, crypto };
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/safe", (context) => {
      const who = whoOf(db, context);
      ensureSafes(db, who);
      const safes = visibleSafes(db, who);
      const items = itemsIn(
        db,
        safes.map((row) => row.id),
      ).map((row) => itemSummary(db, row));
      return context.json(
        safeContentsSchema.parse({
          safes: safes.map((row) => safeView(db, row)),
          items,
          ...usesOf(
            db,
            items.map((item) => item.id),
          ),
        }),
      );
    })
    .get("/workspaces/:ws/safe/items/:id", (context) => {
      const row = requireItem(
        db,
        param(context, "id"),
        whoOf(db, context),
        "read",
      );
      return context.json(safeItemDetailSchema.parse(itemDetail(deps, row)));
    })
    .post(
      "/workspaces/:ws/safe/items",
      jsonBody(saveSafeItemSchema),
      (context) => {
        const row = saveItem(
          deps,
          whoOf(db, context),
          context.req.valid("json"),
        );
        return context.json(
          safeItemDetailSchema.parse(itemDetail(deps, row)),
          201,
        );
      },
    )
    .put(
      "/workspaces/:ws/safe/items/:id",
      jsonBody(saveSafeItemSchema),
      (context) => {
        const who = whoOf(db, context);
        const row = saveItem(
          deps,
          who,
          context.req.valid("json"),
          param(context, "id"),
        );
        return context.json(safeItemDetailSchema.parse(itemDetail(deps, row)));
      },
    )
    .delete("/workspaces/:ws/safe/items/:id", (context) => {
      deleteItem(db, whoOf(db, context), param(context, "id"));
      return context.body(null, 204);
    });
}

/** Shared vaults, and who sees them. */
function sharedSafeRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .post(
      "/workspaces/:ws/safe/safes",
      jsonBody(saveSharedSafeSchema),
      (context) => {
        const id = createSharedSafe(
          db,
          whoOf(db, context),
          context.req.valid("json").name,
        );
        return context.json({ id }, 201);
      },
    )
    .delete("/workspaces/:ws/safe/safes/:id", (context) => {
      deleteSharedSafe(db, whoOf(db, context), param(context, "id"));
      return context.body(null, 204);
    })
    .get("/workspaces/:ws/safe/safes/:id/members", (context) => {
      const members = safeMembers(db, whoOf(db, context), param(context, "id"));
      return context.json(safeMembersSchema.parse({ members }));
    })
    .put(
      "/workspaces/:ws/safe/safes/:id/members",
      jsonBody(safeMembersSchema),
      (context) => {
        const { members } = context.req.valid("json");
        setSafeMembers(db, whoOf(db, context), param(context, "id"), members);
        return context.body(null, 204);
      },
    );
}

/** The vault space (D-097): every route needs the vault open, but the
 *  choice of a key for felis itself (D-155), which shows no value. */
export function safeRoutes(db: Database, crypto: ItemCrypto, unlocks: Unlocks) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/safe-choices", (context) =>
      context.json(
        safeChoicesSchema.parse(
          safeChoices({ db, crypto }, whoOf(db, context)),
        ),
      ),
    )
    .use("/workspaces/:ws/safe/*", requireUnlocked(unlocks))
    .use("/workspaces/:ws/safe", requireUnlocked(unlocks))
    .route("/", itemRoutes(db, crypto))
    .route("/", sharedSafeRoutes(db));
}
