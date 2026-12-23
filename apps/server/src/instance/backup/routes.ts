import { Readable } from "node:stream";
import {
  backupExportSchema,
  backupSettingsSchema,
  backupStateSchema,
  backupTicketSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { csrf } from "hono/csrf";
import { requireAdmin } from "../../api/machines.ts";
import { jsonBody } from "../../api/validate.ts";
import type { Auth } from "../../auth/auth.ts";
import type { ToAuth } from "../../auth/password-routes.ts";
import {
  requireCode,
  requirePassword,
  sessionOf,
} from "../../auth/reauthenticate.ts";
import { hasTotp } from "../../auth/second-factor.ts";
import type { Database } from "../../db/database.ts";
import { AppError } from "../../errors.ts";
import type { Backups } from "./backups.ts";
import type { Exports } from "./export.ts";

type Deps = {
  auth: Auth;
  db: Database;
  origin: string;
  toAuth: ToAuth;
  backups: Backups;
  exports: Exports;
};

/**
 * The instance's backups, for its administrator alone. An export holds every
 * secret: the account's password is asked again, then its code if it has one.
 */
export function backupRoutes(deps: Deps) {
  const { db, backups, exports } = deps;
  async function admin(context: Context): Promise<string> {
    const { user } = await sessionOf(deps.auth, context);
    requireAdmin(db, user.id);
    return user.id;
  }
  async function answer(context: Context, userId: string) {
    const state = await backups.state();
    return context.json(
      backupStateSchema.parse({ ...state, twoFactor: hasTotp(db, userId) }),
    );
  }
  return new Hono()
    .use("/api/instance/backups/*", csrf({ origin: deps.origin }))
    .get("/api/instance/backups", async (context) =>
      answer(context, await admin(context)),
    )
    .post(
      "/api/instance/backups/settings",
      jsonBody(backupSettingsSchema),
      async (context) => {
        const userId = await admin(context);
        await backups.keep(context.req.valid("json").keepDays);
        return answer(context, userId);
      },
    )
    .post(
      "/api/instance/backups/export",
      jsonBody(backupExportSchema),
      async (context) => {
        const userId = await admin(context);
        const { password, code, passphrase } = context.req.valid("json");
        await requirePassword(deps, context, password);
        if (hasTotp(db, userId)) {
          await requireCode(deps, context, code ?? "");
        }
        const ticket = await exports.prepare(userId, passphrase);
        return context.json(backupTicketSchema.parse({ ticket }));
      },
    )
    .get("/api/instance/backups/export/:ticket", async (context) => {
      const userId = await admin(context);
      const content = exports.open(context.req.param("ticket"), userId);
      if (content === undefined) {
        throw new AppError("BACKUP_LINK_USED", "api:errors.backupLinkUsed");
      }
      const day = new Date().toISOString().slice(0, 10);
      return new Response(Readable.toWeb(content) as ReadableStream, {
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": `attachment; filename="felis-${day}.felis"`,
          "cache-control": "no-store",
        },
      });
    });
}
