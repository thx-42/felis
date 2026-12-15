import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readAgentFile } from "../agents/agent-store.ts";
import { member, toolCall, user } from "../db/schema.ts";
import { startMcpHttpServer } from "../mcp/testing/http-server.ts";
import { createMcpRunHarness, type McpRunHarness } from "./testing-mcp.ts";

const echoServer = fileURLToPath(
  new URL("../mcp/testing/echo-server.ts", import.meta.url),
);

let harness: McpRunHarness;
let remote: Awaited<ReturnType<typeof startMcpHttpServer>>;

beforeEach(async () => {
  remote = await startMcpHttpServer();
  harness = await createMcpRunHarness();
});

afterEach(async () => {
  await harness.cleanup();
  await remote.close();
});

const web = () => ({
  name: "web",
  title: "Web",
  config: {
    kind: "remote",
    url: remote.url,
    headers: { Authorization: "Bearer {{vault:test-token}}" },
  },
});

const echo = { tool: { name: "web__echo", input: { text: "miaou" } } };

test("calls a granted server's tool, its token never reaching the model", async () => {
  const { threadId } = await harness.setUp([echo, { text: "Reçu." }], [web()], {
    access: "ask",
    mcp: [{ server: "web" }],
  });
  await harness.say(threadId, "Répète miaou.");
  const thread = await harness.state(threadId);
  // Marked read-only by its server: no question, even in "ask" access.
  expect(thread.toolCalls).toMatchObject([
    { toolName: "web__echo", status: "done", output: "miaou" },
  ]);
  expect(harness.offered()).toContain("web__echo");
  expect(harness.prompts()[1]).toContain("miaou");
  expect(harness.prompts().join()).not.toContain("secret-1");
});

test("offers nothing of a server the agent was not given", async () => {
  const { threadId } = await harness.setUp(
    [echo, { text: "Tant pis." }],
    [web()],
    {},
  );
  await harness.say(threadId, "Répète miaou.");
  const thread = await harness.state(threadId);
  expect(harness.offered()).not.toContain("web__echo");
  expect(thread.toolCalls).toEqual([]);
  expect(thread.messages.at(-1)?.bodyMd).toBe("Tant pis.");
});

test("refuses a tool turned off, and journals the refusal", async () => {
  const { threadId } = await harness.setUp([echo, { text: "Bien." }], [web()], {
    mcp: [{ server: "web", tools: { echo: "deny" } }],
  });
  await harness.say(threadId, "Répète miaou.");
  expect(harness.offered()).not.toContain("web__echo");
  expect((await harness.state(threadId)).toolCalls).toMatchObject([
    { toolName: "web__echo", status: "denied" },
  ]);
});

test("asks for a tool set to ask; 'always' then allows that tool only", async () => {
  const { threadId, path } = await harness.setUp(
    [echo, { text: "Fini." }],
    [web()],
    {
      access: "ask",
      mcp: [{ server: "web", tools: { echo: "ask" } }],
    },
  );
  await harness.say(threadId, "Répète miaou.");
  const pending = (await harness.state(threadId)).toolCalls[0];
  expect(pending).toMatchObject({ status: "pending" });
  await harness.decide(pending?.id, "always");
  const after = await harness.state(threadId);
  expect(after.toolCalls[0]).toMatchObject({ status: "done", output: "miaou" });
  expect(after.messages.at(-1)?.bodyMd).toBe("Fini.");
  const { header } = await readAgentFile(path);
  expect(header.access).toBe("ask");
  expect(header.mcp).toEqual([{ server: "web", tools: { echo: "allow" } }]);
});

test("a member without the agents right may decide once or deny, never always", async () => {
  const step = { tool: { name: "web__echo", input: { text: "miaou" } } };
  const { threadId, workspaceId, path } = await harness.setUp(
    [step, step, step, { text: "Fini." }],
    [web()],
    {
      access: "ask",
      mcp: [{ server: "web", tools: { echo: "ask" } }],
    },
  );
  const other = await harness.signInSecondAccount();
  const userId =
    harness
      .db()
      .select({ id: user.id })
      .from(user)
      .where(eq(user.handle, "lea"))
      .get()?.id ?? "";
  harness
    .db()
    .insert(member)
    .values({ id: "lea-seat", workspaceId, userId, role: "member" })
    .run();
  const pending = async () =>
    (await harness.state(threadId)).toolCalls.find(
      (call) => call.status === "pending",
    )?.id;
  const decide = (
    id: string | undefined,
    decision: "allow" | "deny" | "always",
  ) => other.post(`/api/tool-calls/${id}/decision`, { decision });
  await harness.say(threadId, "Répète miaou.");
  for (const decision of ["allow", "deny"] as const) {
    expect((await decide(await pending(), decision)).status).toBe(200);
    await harness.idle();
  }
  expect((await decide(await pending(), "always")).status).toBe(403);
  await harness.idle();
  const { header } = await readAgentFile(path);
  expect(header.access).toBe("ask");
  expect(header.mcp).toEqual([{ server: "web", tools: { echo: "ask" } }]);
});

test("masks a vault secret echoed by an MCP tool error", async () => {
  const leaky = await startMcpHttpServer(false, true);
  try {
    const { threadId } = await harness.setUp(
      [
        { tool: { name: "web__boom", input: { text: "secret-1" } } },
        { text: "Oups." },
      ],
      [
        {
          name: "web",
          title: "Web",
          config: {
            kind: "remote",
            url: leaky.url,
            headers: { Authorization: "Bearer {{vault:test-token}}" },
          },
        },
      ],
      { mcp: [{ server: "web" }] },
    );
    await harness.say(threadId, "Essaie.");
    const thread = await harness.state(threadId);
    expect(thread.toolCalls[0]).toMatchObject({
      toolName: "web__boom",
      status: "error",
    });
    const row = harness
      .db()
      .select()
      .from(toolCall)
      .all()
      .find((entry) => entry.toolName === "web__boom");
    expect(row?.resultText).toContain("[Redacted]");
    expect(row?.resultText).not.toContain("secret-1");
    expect(row?.displayText).not.toContain("secret-1");
    expect(thread.toolCalls[0]?.output).not.toContain("secret-1");
  } finally {
    await leaky.close();
  }
});

test("runs a local server in the agent's computer, found by name", async () => {
  const local = {
    name: "local",
    title: "Local",
    config: {
      kind: "local",
      command: process.execPath,
      args: [echoServer],
      env: {},
    },
  };
  const found = {
    name: "call_found_tool",
    input: { name: "local__echo", arguments: { text: "ronron" } },
  };
  const { threadId } = await harness.setUp(
    [{ tool: found }, { text: "Voilà." }],
    [local],
    { computer: true, mcp: [{ server: "local" }] },
  );
  await harness.say(threadId, "Répète ronron.");
  expect((await harness.state(threadId)).toolCalls).toMatchObject([
    { toolName: "local__echo", status: "done", output: "ronron" },
  ]);
  expect(harness.started).toEqual([[process.execPath, echoServer]]);
});

test("tells the agent which server cannot be reached, and answers anyway", async () => {
  const down = {
    name: "down",
    title: "Panne",
    config: { kind: "remote", url: "http://127.0.0.1:9/mcp", headers: {} },
  };
  const { threadId } = await harness.setUp(
    [{ text: "Je fais sans." }],
    [down],
    {
      mcp: [{ server: "down" }],
    },
  );
  await harness.say(threadId, "Bonjour.");
  expect(harness.prompts()[0]).toContain("injoignables pour l’instant");
  expect(harness.prompts()[0]).toContain("Panne");
  expect((await harness.state(threadId)).runs.at(-1)?.status).toBe("done");
});
