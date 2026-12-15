// What the delegation tests share: a server, an agent allowed to delegate.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { folderComputers } from "../computers/testing.ts";
import { newId } from "../db/id.ts";
import { agent, member, provider } from "../db/schema.ts";
import type { MacScreen } from "../mac/mac-screen.ts";
import { subscriptionDir } from "../providers/subscriptions.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
export let server: Server;
let root: string;

/** For afterEach: the server and its computers' folder go. */
export async function cleanUp(): Promise<void> {
  await server.cleanup();
  await rm(root, { recursive: true, force: true });
}

const fake = createRequire(import.meta.url).resolve(
  "../providers/codex/fake-app-server.ts",
);

/** The workspace's two providers; returns the fake ChatGPT's folder. */
async function addProviders(workspaceId: string): Promise<string> {
  const chatgpt = newId();
  server.db
    .insert(provider)
    .values([
      {
        id: newId(),
        workspaceId,
        preset: "deepseek",
        name: "deepseek",
        baseUrl: "https://example.test/v1",
        apiKeyRef: server.vault.set(workspaceId, "key", "sk-very-secret"),
      },
      {
        id: chatgpt,
        workspaceId,
        preset: "chatgpt",
        name: "chatgpt",
        baseUrl: "",
        apiKeyRef: null,
      },
    ])
    .run();
  const codexHome = join(subscriptionDir(server.dataDir, chatgpt), "codex");
  await mkdir(codexHome, { recursive: true });
  return codexHome;
}

/**
 * An API-key agent with a computer, allowed to delegate to its own provider
 * and to ChatGPT (the fake app-server). The parent and an API-key sub-agent
 * answer with the next step of one script.
 */
export async function setUp(
  steps: ScriptedStep[],
  access?: "ask",
  mac?: MacScreen,
) {
  root = await mkdtemp(join(tmpdir(), "felis-delegation-"));
  let script = sequenceModel([{ text: "Salut." }]);
  const computers = folderComputers(root);
  server = await createSignedInApp({
    modelFactory: () => script.model,
    computers,
    codexCommand: [process.execPath, fake],
    ...(mac && { mac }),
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
  const codexHome = await addProviders(workspaceId);
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${workspaceId}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  await server.runs.idle();
  const row = server.db
    .select({ id: agent.id, path: agent.filePath, memberId: member.id })
    .from(agent)
    .innerJoin(member, eq(member.agentId, agent.id))
    .where(eq(agent.handle, "moka"))
    .get();
  const path = row?.path ?? "";
  const file = await readAgentFile(path);
  await writeAgentFile(path, {
    ...file,
    header: { ...file.header, computer: true, ...(access && { access }) },
  });
  const allow = (delegates: { provider: string; model: string }[]) =>
    server.browser.get(`/api/agents/${row?.id}/delegates`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ delegates }),
    });
  script = sequenceModel(steps);
  return {
    threadId: created.threadId ?? "",
    home: join(root, row?.memberId ?? ""),
    path,
    codexHome,
    computers,
    allow,
    script: () => script,
  };
}

export async function state(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

export const post = (threadId: string, bodyMd: string) =>
  server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });

export async function until<T>(
  read: () => Promise<T>,
  ok: (value: T) => boolean,
) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = await read();
    if (ok(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Nothing happened in time.");
}

export const delegate = (to: string) => ({
  tool: {
    name: "delegate_task",
    input: { provider: to, task: "Écris fait.txt." },
  },
});
export const bash = (command: string) => ({
  tool: { name: "bash", input: { command } },
});
export const onItsKey = [{ provider: "deepseek", model: "deepseek-chat" }];
