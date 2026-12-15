import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AgentHeader,
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { folderComputers } from "../computers/testing.ts";
import { newId } from "../db/id.ts";
import { agent, member, provider, run } from "../db/schema.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;
let root: string;

afterEach(async () => {
  await server.cleanup();
  await rm(root, { recursive: true, force: true });
});

/** An agent with a computer, greeted, then driven by the given script. */
async function setUp(
  steps: ScriptedStep[],
  access?: "ask",
  computer = true,
  extra: Partial<AgentHeader> = {},
) {
  root = await mkdtemp(join(tmpdir(), "felis-computers-"));
  const computers = folderComputers(root);
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({
    modelFactory: () => script.model,
    computers,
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
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-very-secret"),
    })
    .run();
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents`,
    {
      handle: "moka",
      name: "Moka",
      description: "",
      appearance: { hue: 240, pattern: "solid" },
      provider: "deepseek",
      model: "deepseek-chat",
      body: "Tu es Moka.",
    },
  );
  const body: unknown = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(body));
  const created = createAgentResponseSchema.parse(body);
  await server.runs.idle();
  const row = server.db
    .select({ path: agent.filePath, memberId: member.id })
    .from(agent)
    .innerJoin(member, eq(member.agentId, agent.id))
    .where(eq(agent.handle, "moka"))
    .get();
  const file = await readAgentFile(row?.path ?? "");
  await writeAgentFile(row?.path ?? "", {
    ...file,
    header: {
      ...file.header,
      ...(computer && { computer: true }),
      ...(access && { access }),
      ...extra,
    },
  });
  script = sequenceModel(steps);
  return {
    threadId: created.threadId ?? "",
    home: join(root, row?.memberId ?? ""),
    path: row?.path ?? "",
    computers,
    script: () => script,
  };
}

async function state(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

async function say(threadId: string, bodyMd: string) {
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
}

const bash = (command: string) => ({
  tool: { name: "bash", input: { command } },
});

test("acts on its computer in full access, then answers", async () => {
  const { threadId, home, script } = await setUp([
    bash("echo bonjour > note.txt && cat note.txt"),
    { text: "C’est écrit." },
  ]);
  await say(threadId, "Écris bonjour dans un fichier.");
  const thread = await state(threadId);
  expect(thread.toolCalls).toMatchObject([
    { toolName: "bash", status: "done", output: "bonjour\n", exitCode: 0 },
  ]);
  expect(thread.messages.at(-1)?.bodyMd).toBe("C’est écrit.");
  expect(await readFile(join(home, "note.txt"), "utf8")).toBe("bonjour\n");
  expect(script().prompts[1]).toContain("code de retour 0");
});

test("asks before acting, then goes on once allowed", async () => {
  const { threadId, home } = await setUp(
    [bash("touch fait.txt"), { text: "Fini." }],
    "ask",
  );
  await say(threadId, "Crée un fichier.");
  const waiting = await state(threadId);
  expect(waiting.runs.at(-1)?.status).toBe("waiting");
  const pending = waiting.toolCalls[0];
  expect(pending).toMatchObject({
    status: "pending",
    summary: "touch fait.txt",
  });
  await expect(readFile(join(home, "fait.txt"))).rejects.toThrow();
  const decided = await server.browser.post(
    `/api/tool-calls/${pending?.id}/decision`,
    { decision: "allow" },
  );
  expect(decided.status).toBe(200);
  await server.runs.idle();
  const after = await state(threadId);
  expect(after.toolCalls[0]?.status).toBe("done");
  expect(after.runs.at(-1)?.status).toBe("done");
  expect(after.messages.at(-1)?.bodyMd).toBe("Fini.");
  await readFile(join(home, "fait.txt"));
});

test("a message while a call waits refuses it, and tells the agent why", async () => {
  const { threadId, computers, script } = await setUp(
    [bash("rm -rf photos"), { text: "D’accord, je n’y touche pas." }],
    "ask",
  );
  await say(threadId, "Range mes photos.");
  await say(threadId, "Non, garde-les.");
  const thread = await state(threadId);
  expect(thread.toolCalls[0]?.status).toBe("denied");
  expect(computers.calls).toEqual([]);
  expect(script().prompts[1]).toContain(
    "Refusé par l’humain : Non, garde-les.",
  );
  expect(thread.messages.at(-1)?.bodyMd).toBe("D’accord, je n’y touche pas.");
});

test("always allowing gives full access for good", async () => {
  const { threadId, path } = await setUp(
    [bash("true"), { text: "Ok." }],
    "ask",
  );
  await say(threadId, "Vas-y.");
  const id = (await state(threadId)).toolCalls[0]?.id;
  await server.browser.post(`/api/tool-calls/${id}/decision`, {
    decision: "always",
  });
  await server.runs.idle();
  expect((await readAgentFile(path)).header.access).toBeUndefined();
  expect((await state(threadId)).runs.at(-1)?.status).toBe("done");
});

test("asks a question mid-task and goes on with the answer", async () => {
  const { threadId, script } = await setUp([
    {
      text: "Le rapport est prêt.",
      tool: {
        name: "ask_user",
        input: {
          question: "Sous quelle forme ?",
          options: ["Markdown", "CSV"],
        },
      },
    },
    { text: "Je l’écris en Markdown." },
  ]);
  await say(threadId, "Fais un rapport.");
  const waiting = await state(threadId);
  expect(waiting.runs.at(-1)?.status).toBe("waiting");
  expect(waiting.messages.at(-1)).toMatchObject({
    bodyMd: "Le rapport est prêt.\n\nSous quelle forme ?",
    card: { kind: "choices", options: ["Markdown", "CSV"] },
  });
  await say(threadId, "Markdown");
  expect(script().prompts[1]).toContain('"value":"Markdown"');
  const after = await state(threadId);
  expect(after.messages.at(-1)?.bodyMd).toBe("Je l’écris en Markdown.");
  expect(after.runs).toHaveLength(2);
});

test("refuses the computer to an agent without one", async () => {
  const { threadId, computers } = await setUp(
    [bash("ls"), { text: "Je n’ai pas d’ordinateur." }],
    undefined,
    false,
  );
  await say(threadId, "Liste tes fichiers.");
  const thread = await state(threadId);
  expect(thread.toolCalls[0]?.status).toBe("denied");
  expect(computers.calls).toEqual([]);
});

test("a waiting run keeps waiting across a restart", async () => {
  const { threadId } = await setUp([bash("true"), { text: "Ok." }], "ask");
  await say(threadId, "Vas-y.");
  server.runs.recover();
  await server.runs.idle();
  const runId = (await state(threadId)).runs.at(-1)?.id ?? "";
  const row = server.db.select().from(run).where(eq(run.id, runId)).get();
  expect(row?.status).toBe("waiting");
  expect((await state(threadId)).toolCalls[0]?.status).toBe("pending");
});

test("asks for the agent's effort, chosen per step when auto", async () => {
  const { threadId, script } = await setUp(
    [bash("ls"), { text: "Voilà." }],
    undefined,
    true,
    { effort: "auto", effortMax: "medium" },
  );
  await say(threadId, "Analyse mes fichiers et propose un plan de rangement.");
  // A deep request, capped at medium; then light, after the tool result.
  expect(script().efforts).toEqual(["medium", "low"]);
});

test("/plan : l'agent lit mais n'agit pas, puis agit une fois le plan lancé", async () => {
  const { threadId, home, script } = await setUp([
    bash("echo x > plan.txt"),
    { text: "1. Écrire plan.txt" },
    bash("echo x > plan.txt"),
    { text: "Fait." },
  ]);
  await say(threadId, "/plan Écris plan.txt");
  expect((await state(threadId)).toolCalls.at(-1)?.status).toBe("denied");
  expect(script().prompts[0]).toContain("Mode plan");
  await say(threadId, "Lancer le plan");
  expect((await state(threadId)).toolCalls.at(-1)?.status).toBe("done");
  expect(await readFile(join(home, "plan.txt"), "utf8")).toBe("x\n");
});

test("sends the model the picture of its screen, and asks before a click", async () => {
  const { threadId, computers, script } = await setUp(
    [
      { tool: { name: "screen_screenshot", input: {} } },
      { tool: { name: "screen_click", input: { x: 1, y: 2 } } },
    ],
    "ask",
  );
  // No display here: the commands succeed, and the picture is this text.
  computers.exec = async () => done;
  computers.readFile = async () => ({ content: "UElDVA==", truncated: false });
  await say(threadId, "Regarde ton écran, puis clique.");
  expect((await state(threadId)).toolCalls).toMatchObject([
    { toolName: "screen_screenshot", status: "done" },
    { toolName: "screen_click", status: "pending", summary: "1,2" },
  ]);
  expect(script().prompts[0]).not.toContain("UElDVA==");
  expect(script().prompts[1]).toContain("UElDVA==");
});

const done = {
  exitCode: 0,
  stdout: "1280x800",
  stderr: "",
  truncated: false,
  timedOut: false,
  durationMs: 1,
};
