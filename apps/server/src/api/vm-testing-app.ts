import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type MachineDescription,
  projectSchema,
  type SpawnerResult,
  vmAccountSchema,
  vmMachineCreatedSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, beforeEach } from "vitest";
import { parse } from "yaml";
import type { SpawnerLink } from "../computers/link.ts";
import { machine } from "../db/schema.ts";
import { instanceAdminId } from "../machines/admin.ts";
import type { MachineInstallDeps } from "../machines/install-on-machine.ts";
import { createMachineLinks } from "../machines/machine-links.ts";
import { newEd25519Pair } from "../machines/ssh-keys.ts";
import {
  startTestSshServer,
  type TestSshServer,
} from "../machines/ssh-testing.ts";
import { startFakeDigitalocean } from "../machines/vm/digitalocean-testing.ts";
import { startFakeHetzner } from "../machines/vm/hetzner-testing.ts";
import { personWithItem } from "../safe/testing-items.ts";
import { createSignedInApp } from "./testing.ts";

const apiKey = "secret-api-token-0123456789";
const clientKey = newEd25519Pair();
const gibibyte = 1024 ** 3;
const description: MachineDescription = {
  os: "linux",
  arch: "x64",
  cpus: 4,
  memoryBytes: 16 * gibibyte,
  diskBytes: 80 * gibibyte,
  dockerVersion: "27.3.1",
  gvisor: false,
  lanIsolated: true,
  isolation: "container",
};

type Deps = MachineInstallDeps & { vm: NonNullable<MachineInstallDeps["vm"]> };
type Fake = {
  created: Record<string, unknown>[];
  calls: { method: string; path: string }[];
  failedCreateReplies: number;
  close(): Promise<void>;
};
type Boot = (body: Record<string, unknown>) => Promise<void>;

/** Hetzner's and DigitalOcean's fakes, and how each deletes a server and an image. */
export const vmProviders = [
  {
    kind: "hetzner" as const,
    size: "cpx22",
    region: "fsn1",
    serverDeleted: (externalId: string) => `DELETE /v1/servers/${externalId}`,
    imageDeleted: (imageId: string) => `DELETE /v1/images/${imageId}`,
    async start(deps: Deps, onCreate: Boot): Promise<Fake> {
      const fake = await startFakeHetzner({ token: apiKey, onCreate });
      deps.vm.hetznerUrl = fake.url;
      return fake;
    },
  },
  {
    kind: "digitalocean" as const,
    size: "s-2vcpu-4gb",
    region: "fra1",
    serverDeleted: (externalId: string) => `DELETE /v2/droplets/${externalId}`,
    imageDeleted: (imageId: string) => `DELETE /v2/snapshots/${imageId}`,
    async start(deps: Deps, onCreate: Boot): Promise<Fake> {
      const fake = await startFakeDigitalocean({ token: apiKey, onCreate });
      deps.vm.digitaloceanUrl = fake.url;
      return fake;
    },
  },
];

export type VmProviderCase = (typeof vmProviders)[number];

/** What a provider test sees: the app, the fake, booted servers, felis-node's requests. */
export type VmApp = {
  server: Awaited<ReturnType<typeof createSignedInApp>>;
  fake: Fake | undefined;
  booted: TestSshServer[];
  deps: Deps;
  asked: string[];
};

const app = {} as VmApp;
let bundleDir: string;

/** felis-node, connected back once installed: it answers. */
const link = {
  connected: () => true,
  async request(request: { type: string }) {
    app.asked.push(request.type);
    const result =
      request.type === "machine.describe"
        ? description
        : request.type === "machine.usage"
          ? { cpuPercent: 1, memoryUsedBytes: gibibyte, diskUsedBytes: 0 }
          : { state: "running" };
    return result as SpawnerResult<"machine.describe">;
  },
};

/** Each server "boots" with the host key its cloud-init carries, as a real one would. */
async function bootFromCloudInit(body: Record<string, unknown>) {
  const document = parse(String(body.user_data));
  const ssh = await startTestSshServer({
    hostKey: {
      private: document.ssh_keys.ed25519_private,
      public: document.ssh_keys.ed25519_public,
    },
    clientKey,
    home: "/home/felis",
  });
  app.booted.push(ssh);
  app.deps.vm.sshPort = ssh.port;
}

/** Starts a fresh app around each test of the file; the fake starts with the test. */
export function useVmApp(): VmApp {
  beforeEach(async () => {
    bundleDir = await mkdtemp(join(tmpdir(), "felis-bundle-"));
    const bundlePath = join(bundleDir, "felis-node.mjs");
    await writeFile(bundlePath, "console.log('felis-node');\n");
    app.booted = [];
    app.asked = [];
    app.deps = { bundlePath, vm: { pollMs: 10, bootTimeoutMs: 3_000 } };
    app.server = await createSignedInApp({
      links: { of: () => link as unknown as SpawnerLink },
      machineInstall: app.deps,
      logger: pino({ level: "silent" }),
    });
    app.deps.links = createMachineLinks({
      db: app.server.db,
      localToken: "local",
      logger: pino({ level: "silent" }),
    });
    app.deps.tunnels = { ensure: () => {}, forget: async () => {} };
  });
  afterEach(async () => {
    await app.server.cleanup();
    await app.fake?.close();
    app.fake = undefined;
    await Promise.all(app.booted.map((ssh) => ssh.close()));
    await rm(bundleDir, { recursive: true, force: true });
  });
  return app;
}

export async function json(response: Response) {
  return (await response.json()) as unknown;
}

/** A workspace, an account at the provider, a server made from it and a project on it. */
export async function serverWithProject(provider: VmProviderCase) {
  const { server } = app;
  app.fake = await provider.start(app.deps, bootFromCloudInit);
  const workspaceId = workspaceSchema.parse(
    await json(
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      }),
    ),
  ).id;
  const item = (name: string, value: string) =>
    personWithItem(
      { db: server.db, crypto: server.vault },
      {
        workspaceId,
        userId: instanceAdminId(server.db) ?? "",
        name,
        fields: { kind: "secret", genre: "ssh", value },
      },
    );
  const base = `/api/workspaces/${workspaceId}`;
  const account = vmAccountSchema.parse(
    await json(
      await server.browser.post(`${base}/vm-accounts`, {
        kind: provider.kind,
        name: "Compte",
        apiKeyRef: item("api", apiKey),
        region: provider.region,
        sleepAfterHours: 2,
      }),
    ),
  );
  const keyRef = item("deploy", clientKey.private);
  const created = vmMachineCreatedSchema.parse(
    await json(
      await server.browser.post("/api/instance/machines/vm", {
        accountId: account.id,
        name: "Build",
        size: provider.size,
        keyRef,
      }),
    ),
  );
  const made = projectSchema.parse(
    await json(
      await server.browser.post(`${base}/projects`, {
        name: "kumo-web",
        machineId: created.machine.id,
        source: { kind: "empty" },
        size: "small",
      }),
    ),
  );
  return {
    workspaceId,
    accountId: account.id,
    keyRef,
    machineId: created.machine.id,
    at: `${base}/projects/${made.id}`,
  };
}

export function machineRow(machineId: string) {
  return app.server.db
    .select()
    .from(machine)
    .where(eq(machine.id, machineId))
    .get();
}

export const sleepDeps = () => ({
  db: app.server.db,
  vault: app.server.vault,
  install: app.deps,
});

export const later = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000);
