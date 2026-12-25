import type { Context } from "hono";
import { AppError } from "../errors.ts";
import type { Auth } from "./auth.ts";
import type { ToAuth } from "./password-routes.ts";

/** The person signed in, for a route outside `/api`'s session check. */
export async function sessionOf(auth: Auth, context: Context) {
  const found = await auth.api.getSession({ headers: context.req.raw.headers });
  if (!found) {
    throw new AppError("UNAUTHENTICATED", "common:errors.unauthenticated");
  }
  return found;
}

/** Asks Better Auth through its own route, so that its rate limit applies. */
async function authAccepts(
  deps: { toAuth: ToAuth },
  context: Context,
  path: string,
  body: object,
): Promise<boolean> {
  const headers = new Headers(context.req.raw.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const request = new Request(new URL(`/api/auth${path}`, context.req.url), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const response = await deps.toAuth(context, request);
  if (response.status === 429) {
    throw new AppError("TOO_MANY_TRIES", "api:errors.safeTooManyTries");
  }
  return response.ok;
}

/** The account's password, asked again before something sensitive. */
export async function requirePassword(
  deps: { toAuth: ToAuth },
  context: Context,
  password: string,
): Promise<void> {
  if (!(await authAccepts(deps, context, "/verify-password", { password }))) {
    throw new AppError("SAFE_BAD_PASSWORD", "api:errors.safeBadPassword");
  }
}

/** The authenticator's code, or one of the backup codes. */
export async function requireCode(
  deps: { toAuth: ToAuth },
  context: Context,
  typed: string,
  backup = false,
): Promise<void> {
  const code = typed.replace(/\s/g, "");
  const path = backup
    ? "/two-factor/verify-backup-code"
    : "/two-factor/verify-totp";
  if (!(await authAccepts(deps, context, path, { code }))) {
    throw new AppError("SAFE_BAD_CODE", "api:errors.safeBadCode");
  }
}
