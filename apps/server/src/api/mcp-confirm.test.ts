import { afterEach, beforeEach, expect, test } from "vitest";
import { toolCall } from "../db/schema.ts";
import { startMcpConfirmServer } from "../mcp/testing/confirm-server.ts";
import { createMcpRunHarness, type McpRunHarness } from "./testing-mcp.ts";

let harness: McpRunHarness;
let remote: Awaited<ReturnType<typeof startMcpConfirmServer>>;

beforeEach(async () => {
  remote = await startMcpConfirmServer();
  harness = await createMcpRunHarness();
});

afterEach(async () => {
  await harness.cleanup();
  await remote.close();
});

async function ask() {
  const call = { tool: { name: "mail__read_mail", input: {} } };
  const config = { kind: "remote", url: remote.url, headers: {} };
  const { threadId } = await harness.setUp(
    [call, { text: "Fini." }],
    [{ name: "mail", title: "Mail", config }],
    { mcp: [{ server: "mail" }] },
  );
  await harness.say(threadId, "Lis mon dernier mail.");
  const pending = (await harness.state(threadId)).toolCalls[0];
  return { threadId, pending };
}

test("waits for the human when the server asks to confirm a call", async () => {
  const { threadId, pending } = await ask();
  expect(pending).toMatchObject({
    status: "pending",
    confirmation: "Let felis read your mail?",
  });
  expect((await harness.state(threadId)).runs.at(-1)?.status).toBe("waiting");
  expect(remote.seen).toEqual([]);
});

test.each([
  ["allow", "ALLOW_ONCE"],
  ["always", "ALLOW_TOOL_ALWAYS"],
] as const)(
  "sends '%s' back to the server and gets the result",
  async (decision, choice) => {
    const { threadId, pending } = await ask();
    await harness.decide(pending?.id, decision);
    const after = await harness.state(threadId);
    expect(remote.seen).toEqual([choice]);
    expect(after.toolCalls[0]).toMatchObject({
      status: "done",
      output: "Mail from Ada",
    });
    expect(after.toolCalls[0]?.confirmation).toBeUndefined();
    expect(harness.prompts()[1]).toContain("Mail from Ada");
    expect(after.messages.at(-1)?.bodyMd).toBe("Fini.");
  },
);

test("never answers the server when the human refuses", async () => {
  const { threadId, pending } = await ask();
  await harness.decide(pending?.id, "deny");
  expect(remote.seen).toEqual([]);
  expect((await harness.state(threadId)).toolCalls[0]).toMatchObject({
    status: "denied",
  });
});

test("a decision ending while another call of the turn still runs does not resume yet", async () => {
  const { threadId, pending } = await ask();
  const runId = (await harness.state(threadId)).runs.at(-1)?.id ?? "";
  // A second call of the same turn, approved a moment before, still working.
  harness
    .db()
    .insert(toolCall)
    .values({
      id: "sibling",
      runId,
      threadId,
      callId: "sibling",
      toolName: "mail__read_mail",
      inputJson: {},
      summary: "",
      verdict: "ask",
      status: "running",
      decidedBy: "someone",
      startedAt: new Date(),
    })
    .run();
  await harness.decide(pending?.id, "deny");
  await harness.idle();
  expect((await harness.state(threadId)).runs.at(-1)?.status).toBe("waiting");
});
