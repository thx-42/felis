import { type GatewayNetwork, gatewayNetworks } from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import type { Browser } from "../auth/testing/passkey-client.ts";
import { newId } from "../db/id.ts";
import { machine as machineTable, member, user } from "../db/schema.ts";
import { createGatewayService } from "../gateway/service.ts";
import { type FakeAdapter, fakeAdapter, stubRuns } from "../gateway/testing.ts";
import type {
  GatewayAdapter,
  GatewayAdapterFactory,
  GatewayService,
} from "../gateway/types.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import type { ModelFactory } from "../runs/model.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

export type TestServer = Awaited<ReturnType<typeof createSignedInApp>>;

export type GatewayApp = {
  server: TestServer;
  gateway: GatewayService;
  /** One per started connection: its counters and the messages it sent. */
  fakes: Map<string, FakeAdapter>;
};

const echoWebhook = async (request: Request): Promise<Response> =>
  Response.json({
    echoed: new URL(request.url).pathname,
    method: request.method,
  });

/**
 * A real server whose Gateway runs fake adapters, one per started connection.
 * A machine token, when given, is the only one the Mac bridge accepts.
 */
export async function createGatewayApp(
  options: {
    modelFactory?: ModelFactory;
    machine?: { token: string; machineId: string };
  } = {},
): Promise<GatewayApp> {
  const fakes = new Map<string, FakeAdapter>();
  const adapters = new Map<string, GatewayAdapter>();
  const factories: Partial<Record<GatewayNetwork, GatewayAdapterFactory>> = {};
  for (const network of gatewayNetworks) {
    factories[network] = (context) => {
      // One adapter per connection: a restart keeps its counters in the test.
      const found = adapters.get(context.connection.id);
      if (found) return found;
      const fake = fakeAdapter();
      const adapter: GatewayAdapter =
        network === "whatsapp"
          ? { ...fake.adapter, handleWebhook: echoWebhook }
          : fake.adapter;
      fakes.set(context.connection.id, fake);
      adapters.set(context.connection.id, adapter);
      return adapter;
    };
  }
  const machine = options.machine;
  const created = await createSignedInApp({
    gateway: ({ db, vault, dataDir }) =>
      createGatewayService({
        db,
        modelFactory: options.modelFactory,
        vault,
        dataDir,
        origin: testOrigin,
        logger: pino({ level: "silent" }),
        runs: stubRuns().runs,
        factories,
      }),
    ...(machine && {
      links: {
        of: () => {
          throw new Error("no spawner link in this test");
        },
        machineOfToken: (token: string) =>
          token === machine.token ? machine.machineId : undefined,
      },
    }),
  });
  const gateway = created.gateway;
  if (!gateway) throw new Error("the test server has no Gateway");
  if (machine) {
    created.db
      .insert(machineTable)
      .values({
        id: machine.machineId,
        name: "Test Mac",
        kind: "device",
        state: "online",
        updatedAt: new Date(),
        createdAt: new Date(),
      })
      .run();
  }
  return { server: created, gateway, fakes };
}

/** A workspace with Moka, and the seat its agent member takes. */
export async function workspaceWithAgent(server: TestServer) {
  const { ws, agentId } = await workspaceWithMoka(server);
  const agentMemberId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  return { ws, agentMemberId };
}

/** Léa, signed in and seated as a plain member of the workspace. */
export async function addMember(
  server: TestServer,
  workspaceId: string,
): Promise<Browser> {
  const browser = await server.signInSecondAccount();
  const userId =
    server.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.handle, "lea"))
      .get()?.id ?? "";
  server.db
    .insert(member)
    .values({ id: newId(), workspaceId, userId, role: "member" })
    .run();
  return browser;
}

/** A browser request with a method and an optional JSON body. */
export function send(
  browser: Browser,
  path: string,
  method: string,
  body?: unknown,
): Promise<Response> {
  return browser.get(path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
