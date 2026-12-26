import { type PhoneLinkOpened, phoneLinkClaimSchema } from "@felis/shared";
import type { HttpBindings } from "@hono/node-server";
import { Hono } from "hono";
import { setSignedCookie } from "hono/cookie";
import { z } from "zod";
import { requireUser, type SessionEnv } from "../api/session.ts";
import { jsonBody } from "../api/validate.ts";
import { AppError } from "../errors.ts";
import type { Relay } from "../relay/relay.ts";
import type { Auth } from "./auth.ts";
import type { ToAuth } from "./password-routes.ts";
import { createPhoneLinks } from "./phone-links.ts";

const grantedSchema = z.looseObject({ access_token: z.string() });

/** A page of this instance, never another site: what follows the session. */
function localPath(to: string | undefined): string {
  if (to === undefined || !to.startsWith("/")) return "/";
  const base = "http://felis.invalid";
  const url = URL.canParse(to, base) ? new URL(to, base) : undefined;
  if (url?.origin !== base) return "/";
  return `${url.pathname}${url.search}${url.hash}`.replace(/^\/{2,}/, "/");
}

/**
 * What the phone app needs around the sign-in (D-387): the QR code's meeting
 * point, the key that lets it in through the relay, and the session its web
 * view opens with.
 */
export function phoneRoutes({
  auth,
  toAuth,
  relay,
}: {
  auth: Auth;
  toAuth: ToAuth;
  relay: Pick<Relay, "address" | "keyFor"> | undefined;
}) {
  const links = createPhoneLinks();
  const signedIn = requireUser(auth);
  return (
    new Hono<SessionEnv & { Bindings: Partial<HttpBindings> }>()
      .post("/api/phone-links", signedIn, (context) =>
        context.json({
          ...links.open(context.var.userId),
          relay: relay?.address() ?? null,
        } satisfies PhoneLinkOpened),
      )
      // Public: the phone has no session yet, and the code is 128 random bits.
      .post(
        "/api/phone-links/claim",
        jsonBody(phoneLinkClaimSchema),
        (context) => {
          links.claim(context.req.valid("json"));
          return context.json({ ok: true });
        },
      )
      .get("/api/phone-links/:code", signedIn, (context) =>
        context.json(links.read(context.var.userId, context.req.param("code"))),
      )
      // Better Auth answers; a phone behind the relay also gets its own key.
      .post("/api/auth/device/token", async (context) => {
        const response = await toAuth(context, context.req.raw);
        // No socket when the app is called in process.
        const socket = context.env?.incoming?.socket;
        if (!response.ok || !relay || !socket) return response;
        const granted = grantedSchema.parse(await response.clone().json());
        const key = relay.keyFor(socket, granted.access_token);
        if (key === undefined) return response;
        const headers = new Headers(response.headers);
        headers.delete("content-length");
        return Response.json({ ...granted, relay_key: key }, { headers });
      })
      // A web view sends headers with its first request only: it trades the
      // bearer for the same HttpOnly cookie a browser has. The cookies already
      // there are ignored, so a stale one never decides who is signed in.
      .get("/api/phone-session", async (context) => {
        const authorization = context.req.header("authorization");
        const session =
          authorization === undefined
            ? null
            : await auth.api.getSession({
                headers: new Headers({ authorization }),
              });
        if (!session) {
          throw new AppError(
            "UNAUTHENTICATED",
            "common:errors.unauthenticated",
          );
        }
        const { authCookies, secret } = await auth.$context;
        const { name, attributes } = authCookies.sessionToken;
        await setSignedCookie(context, name, session.session.token, secret, {
          path: "/",
          httpOnly: true,
          sameSite: "Lax",
          secure: attributes.secure ?? false,
          expires: session.session.expiresAt,
        });
        context.header("cache-control", "no-store");
        return context.redirect(localPath(context.req.query("to")));
      })
  );
}
