import type { Hono } from "hono";
import type { ApiDeps } from "./api.ts";
import { devtoolsRoutes } from "./devtools.ts";
import { gatewayRoutes } from "./gateway.ts";
import { gatewayCardRoutes } from "./gateway-card.ts";
import { instanceResetRoutes } from "./instance-reset.ts";
import { machinePairingRoutes } from "./machine-pairing-routes.ts";
import { networkCardRoutes } from "./network-card.ts";
import { relayRoutes } from "./relay.ts";
import type { SessionEnv } from "./session.ts";
import { updateRoutes } from "./updates.ts";

/** Pairing, updates, reset, relay, devtools and Gateway: only for a server that can do them (D-174, D-237, D-285). */
export function mountOptional(routes: Hono<SessionEnv>, deps: ApiDeps) {
  const { db, pairing, updates, reset, devtools, gateway, runs, computers } =
    deps;
  const { vault, modelFactory, pricing } = deps;
  if (updates) routes.route("/", updateRoutes(db, updates));
  if (deps.relay) routes.route("/", relayRoutes(db, deps.relay));
  if (reset) routes.route("/", instanceResetRoutes(db, reset));
  if (devtools)
    routes.route(
      "/",
      devtoolsRoutes(db, { ...devtools, vault, modelFactory, pricing }),
    );
  if (pairing) routes.route("/", machinePairingRoutes(db, pairing));
  routes.route("/", networkCardRoutes({ db, computers, runs }));
  if (gateway) {
    routes.route("/", gatewayRoutes(gateway));
    routes.route("/", gatewayCardRoutes({ db, gateway, runs }));
  }
  return routes;
}
