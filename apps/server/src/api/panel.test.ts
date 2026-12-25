// The menu-bar panel: what waits, what runs and what ended, per reader.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AgentHeader,
  createAgentResponseSchema,
  panelSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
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

async function say(threadId: string, bodyMd: string) {
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
}

async function panel(since = new Date(Date.now() - 3_600_000)) {
  const response = await server.browser.get(
    `/api/panel?since=${since.toISOString()}`,
  );
  const body: unknown = await response.json();
  expect(body).not.toHaveProperty("code");
  return panelSchema.parse(body);
}

test("a question waits in the panel, then the run is done", async () => {
  const { threadId } = await setUp([
    { tool: { name: "ask_user", input: { question: "Markdown ou CSV ?" } } },
    { text: "Je choisis Markdown." },
  ]);
  await say(threadId, "Fais un rapport.");
  const waiting = await panel();
  expect(waiting.needs).toMatchObject([
    {
      kind: "question",
      threadId,
      question: "Markdown ou CSV ?",
      agent: { name: "Moka" },
      // The reader asked for it: their phone follows it (D-387).
      mine: true,
    },
  ]);
  expect(waiting.working).toEqual([]);

  await say(threadId, "CSV.");
  const activity = await server.browser.get("/api/panel/activity");
  expect(await activity.json()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ threadId, excerpt: "Je choisis Markdown." }),
    ]),
  );
  const after = await panel();
  expect(after.needs).toEqual([]);
  expect(after.done).toMatchObject([{ threadId, failed: false, mine: true }]);
  // Work nobody asked for, such as a heartbeat, is not the reader's.
  server.db.update(run).set({ requesterUserId: null }).run();
  expect((await panel()).done).toMatchObject([{ threadId, mine: false }]);
  // What ended before "today" is not listed.
  expect((await panel(new Date(Date.now() + 60_000))).done).toEqual([]);
});

test("a call to approve can be decided from what the panel says", async () => {
  const { threadId } = await setUp(
    [
      { tool: { name: "bash", input: { command: "echo salut" } } },
      { text: "Fait." },
    ],
    "ask",
  );
  await say(threadId, "Dis salut.");
  const [need] = (await panel()).needs;
  if (need?.kind !== "approval") throw new Error("no approval in the panel");
  expect(need.call).toMatchObject({ toolName: "bash", status: "pending" });
  const decided = await server.browser.post(
    `/api/tool-calls/${need.call.id}/decision`,
    { decision: "allow" },
  );
  expect(decided.status).toBe(200);
  await server.runs.idle();
  const activity = await (
    await server.browser.get("/api/panel/activity")
  ).json();
  expect(activity).toContainEqual(
    expect.objectContaining({ threadId, actions: ["bash"] }),
  );
  expect(JSON.stringify(activity)).not.toContain("echo salut");
  expect((await panel()).needs).toEqual([]);
});

test("another account sees nothing of a workspace it is not in", async () => {
  const { threadId } = await setUp([
    { tool: { name: "ask_user", input: { question: "Secret ?" } } },
  ]);
  await say(threadId, "Demande.");
  // The reader is taken out of the workspace.
  server.db.delete(member).where(isNotNull(member.userId)).run();
  expect(
    await (await server.browser.get("/api/panel/activity")).json(),
  ).toEqual([]);
  expect(await panel()).toEqual({
    needs: [],
    working: [],
    done: [],
    next: null,
  });
});

test("the panel refuses a request without its starting time", async () => {
  await setUp([{ text: "Salut." }]);
  const response = await server.browser.get("/api/panel");
  expect(response.status).toBe(400);
});

test("a card of choices left open waits in the panel until it is passed", async () => {
  const { threadId } = await setUp([
    {
      tool: {
        name: "ask_choices",
        input: { question: "Thé ?", options: ["Oui", "Non"], multiple: false },
      },
    },
    { text: "D’accord." },
  ]);
  await say(threadId, "Propose-moi une boisson.");
  expect((await panel(new Date(Date.now() + 60_000))).needs).toMatchObject([
    {
      kind: "question",
      threadId,
      question: "Thé ?",
      card: { options: ["Oui", "Non"] },
    },
  ]);
  await server.browser.post(`/api/threads/${threadId}/skip-question`, {});
  await server.runs.idle();
  expect((await panel()).needs).toEqual([]);
});
