import {
  type SafeState,
  safeStateSchema,
  safeUnlockSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { csrf } from "hono/csrf";
import { jsonBody } from "../api/validate.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { Unlocks } from "../safe/unlocks.ts";
import type { Auth } from "./auth.ts";
import type { ToAuth } from "./password-routes.ts";
import { requireCode, requirePassword, sessionOf } from "./reauthenticate.ts";
import { hasTotp } from "./second-factor.ts";

type Deps = {
  auth: Auth;
  db: Database;
  origin: string;
  toAuth: ToAuth;
  unlocks: Unlocks;
};

/**
 * Opening the vault space: the password again, then an authenticator code,
 * each time (D-097). A passkey protects the sign-in, not the vault (D-205).
 */
export function safeUnlockRoutes(deps: Deps) {
  const { auth, db, unlocks } = deps;
  async function state(context: Context): Promise<SafeState> {
    const { session, user } = await sessionOf(auth, context);
    const remaining = unlocks.remaining(session.id);
    return safeStateSchema.parse({
      unlocked: remaining !== undefined,
      remainingMs: remaining ?? null,
      twoFactor: hasTotp(db, user.id),
    });
  }
  return new Hono()
    .use("/api/safe/*", csrf({ origin: deps.origin }))
    .get("/api/safe/state", async (context) =>
      context.json(await state(context)),
    )
    .post("/api/safe/unlock", jsonBody(safeUnlockSchema), async (context) => {
      const input = context.req.valid("json");
      const { session, user } = await sessionOf(auth, context);
      if (!hasTotp(db, user.id)) {
        throw new AppError(
          "SAFE_TWO_FACTOR_REQUIRED",
          "api:errors.safeTwoFactorRequired",
        );
      }
      await requirePassword(deps, context, input.password);
      await requireCode(deps, context, input.code, input.backup);
      unlocks.open(session.id);
      return context.json(await state(context));
    })
    .post("/api/safe/ping", async (context) => {
      const { session } = await sessionOf(auth, context);
      unlocks.touch(session.id);
      return context.json(await state(context));
    })
    .post("/api/safe/lock", async (context) => {
      const { session } = await sessionOf(auth, context);
      unlocks.close(session.id);
      return context.body(null, 204);
    });
}
