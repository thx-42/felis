import {
  type AgentHeader,
  createAgentResponseSchema,
  type ToolDecision,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { newId } from "../db/id.ts";
import { agent, provider } from "../db/schema.ts";
import {
  startLocalProcess,
  stopLocalProcesses,
} from "../mcp/testing/local-process.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { openSafe } from "../safe/testing.ts";
import { createSignedInApp } from "./testing.ts";

type App = Awaited<ReturnType<typeof createSignedInApp>>;

type Context = {
  server: App;
  script: ReturnType<typeof sequenceModel>;
};

async function post(
  { server }: Context,
  path: string,
  body: unknown,
): Promise<unknown> {
  const response = await server.browser.post(path, body);
  const json: unknown = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(json));
  return json;
}

async function createWorkspace(context: Context): Promise<string> {
  const { db, vault } = context.server;
  const workspaceId = workspaceSchema.parse(
    await post(context, "/api/workspaces", {
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
    }),
  ).id;
  db.insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: vault.set(workspaceId, "key", "sk-very-secret"),
    })
    .run();
  vault.set(workspaceId, "test-token", "secret-1");
  return workspaceId;
}

/** An agent given some MCP servers, greeted, then driven by the script. */
async function setUp(
  context: Context,
  steps: ScriptedStep[],
  servers: unknown[],
  header: Partial<AgentHeader>,
  /** What the hidden guard answers (D-096). */
  guard?: unknown,
) {
  const { db, runs } = context.server;
  const workspaceId = await createWorkspace(context);
  for (const entry of servers) {
    await post(context, `/api/workspaces/${workspaceId}/mcp-servers`, entry);
  }
  const created = createAgentResponseSchema.parse(
    await post(context, `/api/workspaces/${workspaceId}/agents`, {
      handle: "moka",
      name: "Moka",
      description: "",
      appearance: { hue: 240, pattern: "solid" },
      provider: "deepseek",
      model: "deepseek-chat",
      body: "Tu es Moka.",
    }),
  );
  await runs.idle();
  const path =
    db
      .select({ path: agent.filePath })
      .from(agent)
      .where(eq(agent.handle, "moka"))
      .get()?.path ?? "";
  const file = await readAgentFile(path);
  await writeAgentFile(path, {
    ...file,
    header: { ...file.header, ...header },
  });
  context.script = sequenceModel(steps, guard);
  return { threadId: created.threadId ?? "", path, workspaceId };
}

async function state({ server }: Context, threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

async function say({ server }: Context, threadId: string, bodyMd: string) {
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
}

async function decide(
  { server }: Context,
  toolCallId: string | undefined,
  decision: ToolDecision["decision"],
) {
  await server.browser.post(`/api/tool-calls/${toolCallId}/decision`, {
    decision,
  });
  await server.runs.idle();
}

/** A signed-in app with a scripted model, for runs that use MCP servers. */
export async function createMcpRunHarness() {
  const started: string[][] = [];
  const script = sequenceModel([{ text: "Salut." }]);
  const holder = { script };
  const server = await createSignedInApp({
    modelFactory: () => holder.script.model,
    mcpComputers: {
      seatOf: async () => ({
        computerId: "computer-1",
        seat: { number: 1, name: "moka", inherits: false },
        inUse: () => false,
      }),
      openProcess: ({ command }) => {
        started.push(command);
        return startLocalProcess(command).transport;
      },
    },
  });
  const context: Context = Object.assign(holder, { server });
  return {
    /** The commands of the local servers that were started. */
    started,
    post: (path: string, body: unknown) =>
      context.server.browser.post(path, body),
    async get(path: string): Promise<unknown> {
      return (await context.server.browser.get(path)).json();
    },
    idle: () => context.server.runs.idle(),
    signInSecondAccount: (handle?: string, displayName?: string) =>
      context.server.signInSecondAccount(handle, displayName),
    expireAsks: (now: number) => context.server.runs.expireAsks(now),
    request: (path: string) => context.server.browser.get(path),
    put: (path: string, body: unknown) =>
      context.server.browser.get(path, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    setUp: (
      ...input: [ScriptedStep[], unknown[], Partial<AgentHeader>, unknown?]
    ) => setUp(context, ...input),
    guardPrompts: () => context.script.guardPrompts,
    /** Opens the vault space of the signed-in account (D-097). */
    openSafe: () => openSafe(context.server.browser),
    say: (threadId: string, bodyMd: string) => say(context, threadId, bodyMd),
    state: (threadId: string) => state(context, threadId),
    decide: (id: string | undefined, decision: ToolDecision["decision"]) =>
      decide(context, id, decision),
    offered: () =>
      context.script.model.doStreamCalls[0]?.tools?.map((tool) => tool.name) ??
      [],
    prompts: () => context.script.prompts,
    db: () => context.server.db,
    dataDir: () => context.server.dataDir,
    vaultSet: (workspaceId: string, name: string, value: string) =>
      context.server.vault.set(workspaceId, name, value),
    async cleanup() {
      await context.server.cleanup();
      stopLocalProcesses();
    },
  };
}

export type McpRunHarness = Awaited<ReturnType<typeof createMcpRunHarness>>;
