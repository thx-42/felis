import {
  defaultLocale,
  type MachineDescription,
  projectPreviewSchema,
  projectSchema,
  type SpawnerRequest,
  type SpawnerResult,
  workspaceSchema,
} from "@felis/shared";
import { pino } from "pino";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { createScreenRelay } from "../computers/screen-relay.ts";
import { createTestDatabase } from "../db/testing.ts";
import { translate } from "../i18n/i18n.ts";
import {
  ensureLocalMachine,
  refreshLocalMachine,
} from "../machines/local-machine.ts";
import { createPreview } from "../preview/preview.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;

const gibibyte = 1024 ** 3;

const description: MachineDescription = {
  os: "linux",
  arch: "x64",
  cpus: 8,
  memoryBytes: 16 * gibibyte,
  diskBytes: 500 * gibibyte,
  dockerVersion: "27.3.1",
  gvisor: false,
  lanIsolated: true,
  isolation: "container",
};

let server: Server;
let sent: { type: SpawnerRequest["type"] }[];
let previewDb: Awaited<ReturnType<typeof createTestDatabase>>;

beforeEach(async () => {
  sent = [];
  previewDb = await createTestDatabase();
  const link = {
    connected: () => true,
    async request<R extends { type: SpawnerRequest["type"] }>(request: R) {
      sent.push(request);
      const result =
        request.type === "machine.describe"
          ? description
          : request.type === "machine.usage"
            ? { cpuPercent: 1, memoryUsedBytes: 0, diskUsedBytes: 0 }
            : { state: "running" };
      return result as SpawnerResult<R["type"]>;
    },
  } as SpawnerLink;
  const links = { of: () => link };
  const preview = createPreview({
    db: previewDb.db,
    links,
    relay: createScreenRelay(),
    logger: pino({ level: "silent" }),
    origin: new URL("http://localhost:5173"),
    domain: "localhost",
    port: 8787,
  });
  server = await createSignedInApp({ links, preview });
  ensureLocalMachine(
    server.db,
    translate(defaultLocale, "machines:local.name"),
  );
  await refreshLocalMachine(server.db, link);
});

afterEach(async () => {
  await server.cleanup();
  await previewDb.cleanup();
});

async function project() {
  const workspace = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  );
  const base = `/api/workspaces/${workspace.id}/projects`;
  const send = (path: string, body?: unknown) =>
    server.browser.get(`${base}${path}`, {
      method: "POST",
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  const created = projectSchema.parse(
    await (
      await send("", {
        name: "kumo-web",
        machineId: "local",
        source: { kind: "empty" },
        size: "small",
      })
    ).json(),
  );
  return { send, id: created.id };
}

test("opens a preview of a running project on its own origin", async () => {
  const { send, id } = await project();
  const stopped = await send(`/${id}/preview`, { port: 5173 });
  expect(stopped.status).toBe(409);

  await send(`/${id}/start`);
  const opened = projectPreviewSchema.parse(
    await (await send(`/${id}/preview`, { port: 5173 })).json(),
  );
  expect(opened.origin).toMatch(/^http:\/\/p-[a-z2-7]{26}\.localhost:8787$/);
  expect(opened.url).toMatch(
    new RegExp(`^${opened.origin}/__felis/enter\\?t=[\\w-]{43}$`),
  );
  expect((await send(`/${id}/preview`, { port: 0 })).status).toBe(400);
});

test("starts the editor in the person's language, then opens it like a preview", async () => {
  const { send, id } = await project();
  expect((await send(`/${id}/editor`)).status).toBe(409);

  await send(`/${id}/start`);
  const opened = projectPreviewSchema.parse(
    await (await send(`/${id}/editor`)).json(),
  );
  expect(sent).toContainEqual(
    expect.objectContaining({
      type: "project.editor.start",
      projectId: id,
      locale: "fr",
    }),
  );
  expect(opened.origin).toMatch(/^http:\/\/p-[a-z2-7]{26}\.localhost:8787$/);
});
