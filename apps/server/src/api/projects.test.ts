import {
  defaultLocale,
  projectSchema,
  projectsSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { project } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { ensureLocalMachine } from "../machines/local-machine.ts";
import { createSignedInApp } from "./testing.ts";

const input = {
  name: "kumo-web",
  machineId: "local",
  source: { kind: "empty" },
  size: "medium",
};

let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeEach(async () => {
  server = await createSignedInApp();
  ensureLocalMachine(
    server.db,
    translate(defaultLocale, "machines:local.name"),
  );
});

afterEach(async () => {
  await server.cleanup();
});

/** A workspace of the first account, with a sender for its project routes. */
async function setUp() {
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const base = `/api/workspaces/${workspaceId}/projects`;
  const send = (path: string, method: string, body?: unknown) =>
    server.browser.get(`${base}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  return { workspaceId, send };
}

test("creates a medium empty project, stopped, idle after an hour", async () => {
  const { workspaceId, send } = await setUp();

  const response = await send("", "POST", input);
  expect(response.status).toBe(201);
  const created = projectSchema.parse(await response.json());
  expect(created).toMatchObject({
    workspaceId,
    machineId: "local",
    name: "kumo-web",
    source: { kind: "empty" },
    size: "medium",
    cpus: 4,
    memoryBytes: 8 * 1024 ** 3,
    diskBytes: 20 * 1024 ** 3,
    idleMinutes: 60,
    localNetwork: false,
    variables: {},
    state: "stopped",
  });

  const { projects } = projectsSchema.parse(
    await (await send("", "GET")).json(),
  );
  expect(projects).toMatchObject([{ id: created.id, name: "kumo-web" }]);
});

test("refuses a taken name, a name that is not a repository name, an unknown machine", async () => {
  const { send } = await setUp();
  await send("", "POST", input);

  const taken = await send("", "POST", input);
  expect(taken.status).toBe(409);
  expect(await taken.json()).toMatchObject({ code: "PROJECT_NAME_TAKEN" });

  const invalid = await send("", "POST", { ...input, name: "Kumo Web" });
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ code: "INVALID_REQUEST" });

  const noMachine = await send("", "POST", {
    ...input,
    name: "kumo-api",
    machineId: "unknown-machine",
  });
  expect(noMachine.status).toBe(404);
  expect(await noMachine.json()).toMatchObject({ code: "MACHINE_NOT_FOUND" });
});

test("keeps a clone's credential as a vault reference", async () => {
  const { send } = await setUp();
  const source = {
    kind: "clone",
    url: "https://github.com/example/kumo.git",
    credential: "{{vault:github}}",
  };

  const response = await send("", "POST", {
    ...input,
    name: "kumo-clone",
    source,
  });
  expect(response.status).toBe(201);
  expect(projectSchema.parse(await response.json()).source).toEqual(source);

  const raw = await send("", "POST", {
    ...input,
    name: "kumo-secret",
    source: { ...source, credential: "ghp_plain_secret" },
  });
  expect(raw.status).toBe(400);
  expect(await raw.json()).toMatchObject({ code: "INVALID_REQUEST" });
});

test("turns on the local network and stores vault variables", async () => {
  const { send } = await setUp();
  const created = projectSchema.parse(
    await (await send("", "POST", input)).json(),
  );

  const response = await send(`/${created.id}`, "PATCH", {
    localNetwork: true,
    variables: { STRIPE_KEY: "{{vault:stripe-test}}" },
  });
  expect(response.status).toBe(200);
  expect(projectSchema.parse(await response.json())).toMatchObject({
    localNetwork: true,
    variables: { STRIPE_KEY: "{{vault:stripe-test}}" },
  });

  const reread = projectSchema.parse(
    await (await send(`/${created.id}`, "GET")).json(),
  );
  expect(reread.localNetwork).toBe(true);
  expect(reread.variables).toEqual({ STRIPE_KEY: "{{vault:stripe-test}}" });
});

test("sets, rereads and takes away the Git key of a project", async () => {
  const { send } = await setUp();
  const created = projectSchema.parse(
    await (await send("", "POST", input)).json(),
  );
  const path = `/${created.id}`;

  const set = await send(path, "PATCH", { credential: "{{vault:github}}" });
  expect(set.status).toBe(200);
  const reread = projectSchema.parse(await (await send(path, "GET")).json());
  expect(reread.source).toEqual({
    kind: "empty",
    credential: "{{vault:github}}",
  });

  const raw = await send(path, "PATCH", { credential: "ghp_plain_secret" });
  expect(raw.status).toBe(400);
  expect(await raw.json()).toMatchObject({ code: "INVALID_REQUEST" });

  const removed = await send(path, "PATCH", { credential: null });
  expect(removed.status).toBe(200);
  expect(projectSchema.parse(await removed.json()).source).toEqual({
    kind: "empty",
  });
});

test("does not change an archived project", async () => {
  const { send } = await setUp();
  const created = projectSchema.parse(
    await (await send("", "POST", input)).json(),
  );
  server.db
    .update(project)
    .set({ state: "archived" })
    .where(eq(project.id, created.id))
    .run();

  const response = await send(`/${created.id}`, "PATCH", { name: "kumo-old" });
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "PROJECT_ARCHIVED" });
});

test("a human of another workspace sees nothing", async () => {
  const { workspaceId } = await setUp();
  const other = await server.signInSecondAccount();

  const response = await other.get(`/api/workspaces/${workspaceId}/projects`);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "NOT_FOUND" });
});
