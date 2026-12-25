import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentResponseSchema,
  providerModelsSchema,
  providerSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { opencodeOf } from "../providers/opencode/cli.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;
let root: string;
let script: string;
let workspaceId: string;

const fake = createRequire(import.meta.url).resolve(
  "../providers/opencode/fake-opencode.ts",
);
const logSchema = z.object({
  seen: z.array(z.object({ tools: z.array(z.string()), result: z.unknown() })),
  config: z.object({
    model: z.string(),
    agent: z.object({
      felis: z.object({
        prompt: z.string(),
        permission: z.record(z.string(), z.string()),
      }),
    }),
  }),
  env: z.array(z.string()),
  home: z.string(),
  server: z.object({ url: z.string() }),
});

const play = (steps: unknown[]) => writeFile(script, JSON.stringify(steps));
const log = async () =>
  logSchema.parse(JSON.parse(await readFile(`${script}.log`, "utf8")));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "felis-opencode-test-"));
  script = join(root, "script.json");
  server = await createSignedInApp({});
  opencodeOf(server.dataDir, [process.execPath, fake, script]);
  const created = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  workspaceId = workspaceSchema.parse(await created.json()).id;
});

afterEach(async () => {
  await server.cleanup();
  await rm(root, { recursive: true, force: true });
});

const add = () =>
  server.browser.post(
    `/api/workspaces/${workspaceId}/subscriptions/opencode-free`,
    {},
  );

/** An agent on the free models, and its first conversation. */
async function adopt(): Promise<string> {
  await add();
  const created = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents`,
    {
      handle: "moka",
      name: "Moka",
      description: "",
      appearance: { hue: 240, pattern: "solid" },
      provider: "opencode-free",
      model: "hy4-flash-free",
      body: "Tu es Moka.",
    },
  );
  await server.runs.idle();
  return createAgentResponseSchema.parse(await created.json()).threadId ?? "";
}

async function messages(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

test("free models are added without a key, once, the most private one first", async () => {
  const added = await add();
  expect(added.status).toBe(201);
  const provider = providerSchema.parse(await added.json());
  expect(provider.apiKeyRef).toBeNull();
  const listed = await server.browser.get(
    `/api/providers/${provider.id}/models`,
  );
  expect(providerModelsSchema.parse(await listed.json()).models).toEqual([
    "hy4-flash-free",
    "big-pickle",
  ]);
  expect((await add()).status).toBe(409);
});

test("a turn calls our tools, and OpenCode's own stay denied", async () => {
  await play([
    { say: "Je regarde." },
    {
      call: "ask_choices",
      with: {
        question: "Thé ou café ?",
        options: ["Thé", "Café"],
        multiple: false,
      },
    },
    { say: "Voilà." },
  ]);
  const threadId = await adopt();
  const state = await messages(threadId);
  const last = state.messages.at(-1);
  expect(last?.bodyMd).toBe("Je regarde.\n\nVoilà.");
  expect(last?.card).toMatchObject({ question: "Thé ou café ?" });
  const { seen, config, env, home, server: served } = await log();
  expect(seen[0]?.tools.length).toBeGreaterThan(0);
  expect(config.model).toBe("opencode/hy4-flash-free");
  expect(config.agent.felis.prompt).toContain("Tu es Moka.");
  expect(config.agent.felis.permission).toEqual({
    "*": "deny",
    "felis_*": "allow",
  });
  // Nothing of felis's own environment, and nothing left behind.
  expect(env.filter((name) => name.startsWith("FELIS_"))).toEqual([]);
  expect(existsSync(home)).toBe(false);
  await expect(fetch(served.url)).rejects.toThrow();
});

test("the free limit is said as such, with the time it ends", async () => {
  await play([{ limit: 3_600_000 }]);
  const threadId = await adopt();
  const { runs } = await messages(threadId);
  expect(JSON.stringify(runs)).toMatch(
    /Limite gratuite d’OpenCode atteinte ; remise à zéro le/,
  );
});
