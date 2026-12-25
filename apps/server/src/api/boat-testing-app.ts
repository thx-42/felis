import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import {
  type MachineDescription,
  projectSchema,
  type SpawnerRequest,
  type SpawnerResult,
  vmAccountSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, beforeEach } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { machine } from "../db/schema.ts";
import { instanceAdminId } from "../machines/admin.ts";
import type { MachineInstallDeps } from "../machines/install-on-machine.ts";
import { createMachineLinks } from "../machines/machine-links.ts";
import { newEd25519Pair } from "../machines/ssh-keys.ts";
import { type FakeBoat, startFakeBoat } from "../machines/vm/boat-testing.ts";
import { personWithItem } from "../safe/testing-items.ts";
import { createSignedInApp } from "./testing.ts";

type LinkRequest = SpawnerRequest extends infer R
  ? R extends SpawnerRequest
    ? Omit<R, "id">
    : never
  : never;

const gibibyte = 1024 ** 3;
const description: MachineDescription = {
  os: "linux",
  arch: "x64",
  cpus: 2,
  memoryBytes: 3.8 * gibibyte,
  diskBytes: 51 * gibibyte,
  dockerVersion: "27.3.1",
  gvisor: false,
  lanIsolated: true,
  isolation: "container",
};

/** What a boat test sees: the app, boat's fake, and what felis-node was asked. */
export type BoatApp = {
  server: Awaited<ReturnType<typeof createSignedInApp>>;
  fake: FakeBoat;
  requests: LinkRequest[];
  tunnels: string[];
  logs: string[];
};

export const boatApiKey = "boat_secret-api-key-0123456789";

let bundleDir: string;
let clientPrivateKey: string;
const app = {} as BoatApp;

/** felis-node as the server sees it once connected back: it answers. */
const link = {
  connected: () => true,
  async request<R extends LinkRequest>(
    request: R,
  ): Promise<SpawnerResult<R["type"]>> {
    app.requests.push(request);
    const result =
      request.type === "machine.describe"
        ? description
        : request.type === "machine.usage"
          ? { cpuPercent: 1, memoryUsedBytes: gibibyte, diskUsedBytes: 0 }
          : { state: "running" };
    return result as SpawnerResult<R["type"]>;
  },
};

/** Starts a fresh app and boat fake around each test of the file. */
export function useBoatApp(): BoatApp {
  beforeEach(async () => {
    const clientKey = newEd25519Pair();
    app.fake = await startFakeBoat({ apiKey: boatApiKey, clientKey });
    bundleDir = await mkdtemp(join(tmpdir(), "felis-boat-"));
    const bundlePath = join(bundleDir, "felis-node.mjs");
    await writeFile(bundlePath, "console.log('felis-node');\n");
    app.requests = [];
    app.tunnels = [];
    app.logs = [];
    const sink = new Writable({
      write(chunk, _encoding, done) {
        app.logs.push(String(chunk));
        done();
      },
    });
    const install: MachineInstallDeps = {
      bundlePath,
      vm: { boatUrl: app.fake.url, pollMs: 10, bootTimeoutMs: 10_000 },
      tunnels: {
        ensure: (id) => app.tunnels.push(`ensure ${id}`),
        forget: async (id) => {
          app.tunnels.push(`forget ${id}`);
        },
      },
    };
    app.server = await createSignedInApp({
      links: { of: () => link as unknown as SpawnerLink },
      machineInstall: install,
      logger: pino({ level: "debug" }, sink),
    });
    install.links = createMachineLinks({
      db: app.server.db,
      localToken: "local-test-token",
      logger: pino({ level: "silent" }),
    });
    clientPrivateKey = clientKey.private;
  });

  afterEach(async () => {
    await app.server.cleanup();
    await app.fake.close();
    await rm(bundleDir, { recursive: true, force: true });
  });
  return app;
}

export async function json(response: Response) {
  return (await response.json()) as unknown;
}

/** A workspace with a boat account, and a small project on it. */
export async function boatProject() {
  const workspaceId = workspaceSchema.parse(
    await json(
      await app.server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      }),
    ),
  ).id;
  const userId = instanceAdminId(app.server.db) ?? "";
  const item = (name: string, value: string, genre: "token" | "ssh") =>
    personWithItem(
      { db: app.server.db, crypto: app.server.vault },
      { workspaceId, userId, name, fields: { kind: "secret", genre, value } },
    );
  const apiKeyRef = item("boat", boatApiKey, "token");
  const keyRef = item("boat-ssh", clientPrivateKey, "ssh");
  const base = `/api/workspaces/${workspaceId}`;
  const account = vmAccountSchema.parse(
    await json(
      await app.server.browser.post(`${base}/vm-accounts`, {
        kind: "boat",
        name: "boat",
        apiKeyRef,
      }),
    ),
  );
  const created = projectSchema.parse(
    await json(
      await app.server.browser.post(`${base}/projects`, {
        name: "kumo-web",
        vm: { accountId: account.id, keyRef },
        source: { kind: "empty" },
        size: "small",
      }),
    ),
  );
  const at = `${base}/projects/${created.id}`;
  const post = (path: string) => app.server.browser.post(`${at}${path}`, {});
  return { created, at, post, workspaceId };
}

export function machineOf(machineId: string) {
  return app.server.db
    .select()
    .from(machine)
    .where(eq(machine.id, machineId))
    .get();
}

export function onlySandbox() {
  const [box] = [...app.fake.sandboxes.values()];
  if (!box) throw new Error("no sandbox");
  return box;
}
