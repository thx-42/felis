import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { folderComputers } from "../computers/testing.ts";
import { newId } from "../db/id.ts";
import { agent, provider, user } from "../db/schema.ts";
import { createCodexPool } from "../providers/codex/pool.ts";
import { subscriptionDir } from "../providers/subscriptions.ts";
import { createRunService } from "../runs/service.ts";
import { scriptedModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;
let root: string;

afterEach(async () => {
  await server.cleanup();
  await rm(root, { recursive: true, force: true });
});

const fake = createRequire(import.meta.url).resolve(
  "../providers/codex/fake-app-server.ts",
);

/** A ChatGPT agent with a computer, answered by the fake app-server. */
async function setUp(access?: "ask") {
  root = await mkdtemp(join(tmpdir(), "felis-codex-runs-"));
  server = await createSignedInApp({
    computers: folderComputers(root),
    codexCommand: [process.execPath, fake],
  });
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
  const providerId = newId();
  server.db
    .insert(provider)
    .values({
      id: providerId,
      workspaceId,
      preset: "chatgpt",
      name: "chatgpt",
      baseUrl: "",
      apiKeyRef: null,
    })
    .run();
  const home = join(subscriptionDir(server.dataDir, providerId), "codex");
  await mkdir(home, { recursive: true });
  const play = (steps: unknown[]) =>
    writeFile(join(home, "fake-script.json"), JSON.stringify(steps));
  await play([{ say: "Salut." }]);
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${workspaceId}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "chatgpt",
        model: "gpt-test",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  await server.runs.idle();
  const row = server.db
    .select()
    .from(agent)
    .where(eq(agent.handle, "moka"))
    .get();
  const file = await readAgentFile(row?.filePath ?? "");
  await writeAgentFile(row?.filePath ?? "", {
    ...file,
    header: { ...file.header, computer: true, ...(access && { access }) },
  });
  const log = async () =>
    (await readFile(join(home, "fake-log.jsonl"), "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line): unknown => JSON.parse(line));
  return { threadId: created.threadId ?? "", play, log };
}

async function state(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

/** Posts without waiting for the run: a CLI turn may stay open. */
function post(threadId: string, bodyMd: string) {
  return server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
}

async function until<T>(read: () => Promise<T>, ok: (value: T) => boolean) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = await read();
    if (ok(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Délai dépassé");
}

const methodIs = (method: string) => (entry: unknown) =>
  typeof entry === "object" &&
  entry !== null &&
  "method" in entry &&
  entry.method === method;

test("answers through Codex, running our tools on its computer", async () => {
  const { threadId, play, log } = await setUp();
  await play([
    { say: "Je regarde." },
    { tool: "bash", arguments: { command: "echo bonjour" } },
    { say: "Fini." },
  ]);
  await post(threadId, "Dis bonjour dans ton terminal.");
  await server.runs.idle();
  const thread = await state(threadId);
  expect(thread.toolCalls).toMatchObject([
    { toolName: "bash", status: "done", output: "bonjour\n" },
  ]);
  expect(thread.messages.at(-1)?.bodyMd).toBe("Fini.");
  const entries = await log();
  const started = JSON.stringify(
    entries.filter(methodIs("thread/start")).at(-1),
  );
  expect(started).toContain('"name":"bash"');
  expect(started).toContain('"name":"ask_user"');
  expect(started).toContain("Tu es Moka.");
  expect(JSON.stringify(entries)).toContain('"name":"felis"');
  expect(JSON.stringify(entries)).toContain("bonjour\\n");
});

test("keeps one Codex thread per conversation, and sends only what is new", async () => {
  const { threadId, play, log } = await setUp();
  await play([{ say: "D’accord." }]);
  await post(threadId, "Premier message.");
  await server.runs.idle();
  await post(threadId, "Second message.");
  await server.runs.idle();
  const entries = await log();
  const resumed = entries.filter(methodIs("thread/resume"));
  expect(resumed.length).toBeGreaterThan(0);
  const last = JSON.stringify(entries.filter(methodIs("turn/start")).at(-1));
  expect(last).toContain("Second message.");
  expect(last).not.toContain("Premier message.");
});

test("an action waits for approval, the turn staying open", async () => {
  const { threadId, play } = await setUp("ask");
  await play([
    { tool: "bash", arguments: { command: "echo oui" } },
    { say: "Fait." },
  ]);
  await post(threadId, "Vas-y.");
  const waiting = await until(
    () => state(threadId),
    (s) => s.toolCalls[0]?.status === "pending",
  );
  expect(waiting.runs.at(-1)?.status).toBe("waiting");
  await server.browser.post(
    `/api/tool-calls/${waiting.toolCalls[0]?.id}/decision`,
    {
      decision: "allow",
    },
  );
  await server.runs.idle();
  const after = await state(threadId);
  expect(after.toolCalls[0]).toMatchObject({ status: "done", output: "oui\n" });
  expect(after.runs.at(-1)?.status).toBe("done");
  expect(after.messages.at(-1)?.bodyMd).toBe("Fait.");
});

test("refuses Codex's own file edits", async () => {
  const { threadId, play, log } = await setUp();
  await play([{ edit: true }, { say: "Je n’ai pas pu." }]);
  await post(threadId, "Modifie un fichier.");
  await server.runs.idle();
  expect(JSON.stringify(await log())).toContain('"decision":"decline"');
});

test("a spent quota ends the run with a clear message", async () => {
  const { threadId, play } = await setUp();
  await play([{ quota: true }]);
  await post(threadId, "Encore ?");
  await server.runs.idle();
  const last = (await state(threadId)).runs.at(-1);
  expect(last?.status).toBe("error");
  expect(last?.error).toContain("Quota ChatGPT atteint");
});

test("stopping a run interrupts the Codex turn", async () => {
  const { threadId, play, log } = await setUp();
  await play([{ say: "Je commence…" }, { hang: true }]);
  await post(threadId, "Longue tâche.");
  const running = await until(
    () => state(threadId),
    (s) => (s.runs.at(-1)?.text ?? "").includes("Je commence"),
  );
  await server.browser.post(`/api/runs/${running.runs.at(-1)?.id}/cancel`, {});
  await server.runs.idle();
  expect((await state(threadId)).runs.at(-1)?.status).toBe("cancelled");
  expect((await log()).some(methodIs("turn/interrupt"))).toBe(true);
});

test("after a restart, the decision opens a new turn with what was done", async () => {
  const { threadId, play, log } = await setUp("ask");
  await play([{ tool: "bash", arguments: { command: "echo oui" } }]);
  await post(threadId, "Vas-y.");
  const waiting = await until(
    () => state(threadId),
    (s) => s.toolCalls[0]?.status === "pending",
  );
  // A second run service on the same base: the first one's turn is lost.
  const codex = createCodexPool({
    dataDir: server.dataDir,
    logger: pino({ level: "silent" }),
    command: [process.execPath, fake],
  });
  const restarted = createRunService({
    db: server.db,
    vault: server.vault,
    registry: createSecretRegistry(),
    modelFactory: () => scriptedModel([]),
    computers: folderComputers(root),
    codex,
  });
  restarted.recover();
  expect((await state(threadId)).runs.at(-1)?.status).toBe("waiting");
  await play([{ say: "C’est fait." }]);
  const userId = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  await restarted.decide({
    userId,
    toolCallId: waiting.toolCalls[0]?.id ?? "",
    decision: { decision: "allow" },
  });
  await restarted.idle();
  await codex.stopAll();
  const last = JSON.stringify(
    (await log()).filter(methodIs("turn/start")).at(-1),
  );
  expect(last).toContain("interrompu par un redémarrage");
  expect(last).toContain("oui");
  expect((await state(threadId)).messages.at(-1)?.bodyMd).toBe("C’est fait.");
  // The first service still holds the lost turn: a real restart killed it.
  await server.runs.cancel(waiting.runs.at(-1)?.id ?? "");
});

test("the words before a question reach it whole", async () => {
  const { threadId, play } = await setUp();
  await play([
    { say: "Y a-t-il " },
    { say: "quelque chose ?" },
    { tool: "ask_user", arguments: { question: "À savoir ?" } },
    { say: "Noté." },
  ]);
  await post(threadId, "Bonjour.");
  const asked = await until(
    () => state(threadId),
    (value) => value.messages.at(-1)?.card?.kind === "choices",
  );
  expect(asked.messages.at(-1)?.bodyMd).toContain("quelque chose ?");
  await post(threadId, "Rien.");
  await server.runs.idle();
});
