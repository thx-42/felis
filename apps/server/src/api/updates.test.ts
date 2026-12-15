import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createAgentResponseSchema,
  instanceUpdateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { member, provider, run } from "../db/schema.ts";
import { createJob } from "../runs/job.ts";
import { createHold } from "../updates/hold.ts";
import { createUpdates } from "../updates/service.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

afterEach(async () => {
  await server.cleanup();
});

/** Version 1.1.0 is out; installing it is only counted. */
function published() {
  const highlights = [{ icon: "code" as const, text: { fr: "Plus vite" } }];
  const source = {
    installed: 0,
    updatable: async () => "yes" as const,
    fetchLater: async () => ({
      version: "1.1.0",
      highlights,
      install: async () => {
        source.installed += 1;
      },
    }),
  };
  return source;
}

/** Nox, an agent answering right now; returns what ends its turn. */
async function agentAtWork() {
  const { browser, db, vault, runs } = server;
  const workspace = await browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const { id } = workspaceSchema.parse(await workspace.json());
  db.insert(provider)
    .values({
      id: newId(),
      workspaceId: id,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: vault.set(id, "key", "sk-test"),
    })
    .run();
  const created = await browser.post(`/api/workspaces/${id}/agents`, {
    handle: "nox",
    name: "Nox",
    description: "Assistant",
    appearance: { hue: 24, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Nox.",
  });
  const { threadId = "" } = createAgentResponseSchema.parse(
    await created.json(),
  );
  await runs.idle();
  const nox = db.select().from(member).where(isNotNull(member.agentId)).get();
  const job = createJob(db, threadId, nox?.id ?? "");
  return () =>
    db.update(run).set({ status: "done" }).where(eq(run.id, job.runId)).run();
}

async function state(response: Promise<Response> | Response) {
  const answered = await response;
  expect(answered.status).toBe(200);
  return instanceUpdateSchema.parse(await answered.json());
}

test("an update waits for the agents at work, or is called off", async () => {
  const source = published();
  server = await createSignedInApp({ updateSource: source });
  const { browser, updates } = server;
  const finished = await agentAtWork();

  const found = await state(browser.post("/api/updates/check", {}));
  expect(found).toMatchObject({
    current: "1.0.0",
    auto: true,
    next: { version: "1.1.0" },
    working: [{ name: "Nox" }],
    othersWorking: 0,
  });

  const install = (when: string) =>
    browser.post("/api/updates/install", { when });
  expect((await state(install("idle"))).phase).toBe("waiting");
  await updates.look();
  expect(source.installed).toBe(0);
  const calledOff = await state(
    browser.get("/api/updates/install", { method: "DELETE" }),
  );
  expect(calledOff.phase).toBe("idle");

  await install("idle");
  finished();
  await updates.look();
  expect(source.installed).toBe(1);
  // Not twice: it is under way.
  expect((await install("now")).status).toBe(409);
});

test("a failed update is told once, and never tried again by itself", async () => {
  const source = published();
  server = await createSignedInApp();
  const { browser, db, dataDir } = server;
  await browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  let time = new Date("2026-12-13T14:00:00Z");
  const updates = createUpdates({
    db,
    dataDir,
    current: "1.0.0",
    source,
    hold: createHold(),
    now: () => time,
  });
  await updates.check();
  await updates.look();
  expect(source.installed).toBe(0);
  // Three in the morning in Paris.
  time = new Date("2026-12-14T02:00:00Z");
  await updates.setAuto(false);
  await updates.look();
  expect(source.installed).toBe(0);
  await updates.setAuto(true);
  await updates.look();
  expect(source.installed).toBe(1);

  const outcome = {
    version: "1.1.0",
    from: "1.0.0",
    at: "2026-12-14T02:00:09.000Z",
    ok: false,
    noSpace: false,
  };
  await writeFile(
    join(dataDir, "update-outcome.json"),
    JSON.stringify(outcome),
  );
  await updates.look();
  await updates.look();
  expect(source.installed).toBe(1);
  expect((await state(browser.get("/api/updates"))).outcome).toEqual(outcome);
  const read = await state(
    browser.get("/api/updates/outcome", { method: "DELETE" }),
  );
  expect(read.outcome).toBeNull();
});

test("only the administrator updates felis", async () => {
  server = await createSignedInApp({ updateSource: published() });
  const other = await server.signInSecondAccount();
  expect((await other.get("/api/updates")).status).toBe(403);
  const asked = await other.post("/api/updates/install", { when: "now" });
  expect(asked.status).toBe(403);
});

test("switching channel drops what was ready and looks in the other one", async () => {
  const published = {
    asked: [] as string[],
    updatable: async () => "yes" as const,
    fetchLater: async (_current: string, channel: "stable" | "nightly") => {
      published.asked.push(channel);
      if (channel === "stable") return undefined;
      const version = "1.1.0-nightly.202612150305";
      return { version, highlights: [], install: async () => {} };
    },
  };
  server = await createSignedInApp({ updateSource: published });
  const { browser } = server;
  const choose = (channel: string) =>
    browser.get("/api/updates/channel", {
      method: "PUT",
      body: JSON.stringify({ channel }),
      headers: { "content-type": "application/json", origin: testOrigin },
    });

  expect((await state(choose("nightly"))).channel).toBe("nightly");
  await expect
    .poll(async () => (await state(browser.get("/api/updates"))).next?.version)
    .toBe("1.1.0-nightly.202612150305");
  expect(await state(choose("stable"))).toMatchObject({
    channel: "stable",
    next: null,
  });
  await expect.poll(() => published.asked).toEqual(["nightly", "stable"]);
  expect((await choose("beta")).status).toBe(400);
});
