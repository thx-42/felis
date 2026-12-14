import {
  passwordRegistrationSchema,
  passwordSignInSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { jsonBody } from "../api/validate.ts";
import type { Auth } from "./auth.ts";
import { accountEmail } from "./registration.ts";
import type { Setup } from "./setup.ts";

/** Sends a request to Better Auth as if the browser had made it. */
export type ToAuth = (context: Context, request: Request) => Promise<Response>;

/** No account has this e-mail: Better Auth still spends the time of a check. */
const nobody = accountEmail("nobody");

function signInRequest(
  context: Context,
  body: { email: string; password: string; rememberMe?: boolean },
): Request {
  const url = new URL("/api/auth/sign-in/email", context.req.url);
  const headers = new Headers(context.req.raw.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const signInResultSchema = z.looseObject({
  twoFactorRedirect: z.boolean().optional(),
  twoFactorMethods: z.array(z.string()).optional(),
});

/**
 * Better Auth lists the second factors it knows; the passkey is one of them
 * for an account that has one, so the page can offer it.
 */
async function withPasskeyMethod(
  response: Response,
  offerPasskey: boolean,
): Promise<Response> {
  if (!response.ok || !offerPasskey) return response;
  const result = signInResultSchema.safeParse(await response.clone().json());
  if (!result.success || result.data.twoFactorRedirect !== true) {
    return response;
  }
  const methods = [...(result.data.twoFactorMethods ?? []), "passkey"];
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(
    JSON.stringify({ ...result.data, twoFactorMethods: methods }),
    { status: response.status, headers },
  );
}

/**
 * Passwords are checked by Better Auth, through its own route, so that its
 * rate limit and the two-factor step apply. Accounts are known here by
 * their handle, and Better Auth by an e-mail nobody types.
 */
export function passwordRoutes(options: {
  auth: Auth;
  setup: Setup;
  toAuth: ToAuth;
}) {
  const { auth, setup, toAuth } = options;
  return new Hono()
    .post(
      "/api/sign-in/password",
      jsonBody(passwordSignInSchema),
      async (c) => {
        const { handle, password, rememberMe } = c.req.valid("json");
        const userId = setup.userIdOf(handle);
        const email = userId ? accountEmail(userId) : nobody;
        const body = {
          email,
          password,
          // `false` asks for a session that ends with the browser.
          ...(rememberMe === undefined ? {} : { rememberMe }),
        };
        const response = await toAuth(c, signInRequest(c, body));
        return withPasskeyMethod(
          response,
          userId !== undefined && setup.hasPasskey(userId),
        );
      },
    )
    .post(
      "/api/setup/password",
      jsonBody(passwordRegistrationSchema),
      async (c) => {
        const { context, password } = c.req.valid("json");
        const passwordHash = await (await auth.$context).password.hash(
          password,
        );
        const registrant = setup.registerPassword(context, passwordHash);
        const email = accountEmail(registrant.userId);
        return toAuth(c, signInRequest(c, { email, password }));
      },
    );
}
