import type { Health } from "@felis/shared";
import { getConnInfo } from "@hono/node-server/conninfo";
import { type Context, Hono } from "hono";
import type { Logger } from "pino";
import { type ApiDeps, apiRoutes } from "./api/api.ts";
import { artifactFileRoutes } from "./api/artifact-files.ts";
import { errorHandler } from "./api/errors.ts";
import { gatewayPublicRoutes } from "./api/gateway-public.ts";
import { hookRoutes } from "./api/hooks.ts";
import { publicArtifactRoutes } from "./api/public-artifacts.ts";
import type { Auth } from "./auth/auth.ts";
import { passwordRoutes, type ToAuth } from "./auth/password-routes.ts";
import { phoneRoutes } from "./auth/phone-routes.ts";
import { safeUnlockRoutes } from "./auth/safe-unlock-routes.ts";
import type { Setup } from "./auth/setup.ts";
import { setupRoutes } from "./auth/setup-routes.ts";
import { logUnreadableCardsTo } from "./chat/card.ts";
import type { TrustProxy } from "./env.ts";
import { withClientIp } from "./http/client-ip.ts";
import { macInstallRoutes } from "./http/mac-install.ts";
import { securityHeaders } from "./http/security-headers.ts";
import { webRoutes } from "./http/web.ts";
import { translate } from "./i18n/i18n.ts";
import { detectLocale, requestLocale } from "./i18n/request-locale.ts";
import { backupRoutes } from "./instance/backup/routes.ts";
import { createUnlocks } from "./safe/unlocks.ts";

function remoteAddress(context: Context): string | undefined {
  // No socket when the app is called in process, without the Node server.
  if (!context.env || !("incoming" in context.env)) return undefined;
  return getConnInfo(context).remote.address;
}

/** Routes outside the session check: hooks, webhooks and public files. */
function mountPublic(
  app: Hono,
  api: ApiDeps,
  auth: Auth,
  logger: Logger | undefined,
): void {
  // Public: a webhook's bearer secret is its only credential.
  app.route("/", hookRoutes(api.db, api.vault, api.workflows, logger));
  // Public: a webhook's own signature, or the Mac bridge's machine token.
  if (api.gateway) {
    app.route(
      "/",
      gatewayPublicRoutes({
        db: api.db,
        gateway: api.gateway,
        machineOfToken: api.links?.machineOfToken,
      }),
    );
  }
  // Public: a token, or the artifact's own visibility, decides (D-120).
  app.route("/", artifactFileRoutes(api.db, api.artifactKey, api.origin));
  app.route(
    "/",
    publicArtifactRoutes({
      db: api.db,
      auth,
      key: api.artifactKey,
      origin: api.origin,
      dataDir: api.dataDir,
      models: api,
    }),
  );
}

export function createApp({
  auth,
  setup,
  trustProxy = { kind: "none" },
  webDir,
  api,
  logger,
  mount,
}: {
  auth: Auth;
  setup: Setup;
  trustProxy?: TrustProxy;
  webDir?: string;
  api?: ApiDeps;
  logger?: Logger;
  /** Routes outside the session check, such as the spawner's socket. */
  mount?: (app: Hono) => void;
}) {
  const app = new Hono();
  app.onError(errorHandler(logger));
  if (logger) logUnreadableCardsTo(logger);
  app.use(detectLocale);
  const frameSource = api?.preview?.frameSource();
  app.use(securityHeaders(frameSource === undefined ? [] : [frameSource]));
  app.get("/api/health", (context) =>
    context.json({ status: "ok", name: "felis" } satisfies Health),
  );
  app.route("/", macInstallRoutes());
  const toAuth: ToAuth = (context, request) =>
    auth.handler(withClientIp(request, trustProxy, remoteAddress(context)));
  // Only /api/sign-in/password reaches it, with the e-mail of a handle.
  app.post("/api/auth/sign-in/email", (context) => context.notFound());
  app.on(["GET", "POST"], "/api/auth/*", (context) =>
    toAuth(context, context.req.raw),
  );
  app.route("/", setupRoutes(setup));
  app.route("/", passwordRoutes({ auth, setup, toAuth }));
  app.route(
    "/",
    phoneRoutes(auth, () => api?.relay?.address() ?? null),
  );
  mount?.(app);
  if (api) {
    const unlocks = createUnlocks();
    app.route("/", safeUnlockRoutes({ ...api, toAuth, unlocks }));
    if (api.backups) {
      app.route("/", backupRoutes({ ...api, ...api.backups, toAuth }));
    }
    mountPublic(app, api, auth, logger);
    // Mounted last: its session check applies to every remaining /api route.
    app.route(
      "/api",
      apiRoutes({ ...api, unlocks, ...(logger && { logger }) }),
    );
  }
  if (webDir) app.route("/", webRoutes(webDir));
  app.notFound((context) => {
    const locale = requestLocale(context);
    return context.req.path.startsWith("/api/")
      ? context.json(
          {
            code: "NOT_FOUND",
            message: translate(locale, "api:errors.routeNotFound"),
          },
          404,
        )
      : context.text(translate(locale, "api:errors.pageNotFound"), 404);
  });
  return app;
}
