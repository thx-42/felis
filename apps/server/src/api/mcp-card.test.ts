import {
  mcpAccessSchema,
  mcpConnectSchema,
  mcpServerListSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { member, user } from "../db/schema.ts";
import { startMcpHttpServer } from "../mcp/testing/http-server.ts";
import { startMcpOAuthServer } from "../mcp/testing/oauth-server.ts";
import { createMcpRunHarness, type McpRunHarness } from "./testing-mcp.ts";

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

const proposal = () => ({
  tool: {
    name: "propose_mcp_server",
    input: {
      title: "Echo",
      remote: {
        url: remote.url,
        auth: "header",
        header: { name: "Authorization", prefix: "Bearer ", label: "Jeton" },
      },
    },
  },
});

/** The agent proposes; returns the card's message and the proposing agent. */
async function proposed() {
  const setUp = await harness.setUp(
    // A card ends the run: the next step answers the human’s acceptance.
    [proposal(), { text: "C’est prêt." }],
    [],
    {},
  );
  await harness.say(setUp.threadId, "Branche l’écho.");
  const thread = await harness.state(setUp.threadId);
  const message = thread.messages.find((entry) => entry.card?.kind === "mcp");
  if (!message) throw new Error("no card");
  return { ...setUp, message };
}

test("nothing is added until a human accepts; then it works at once", async () => {
  const { threadId, workspaceId, message } = await proposed();
  const base = `/api/workspaces/${workspaceId}`;
  const servers = async () =>
    mcpServerListSchema.parse(await harness.get(`${base}/mcp-servers`)).servers;
  expect(await servers()).toEqual([]);

  const response = await harness.post(`/api/messages/${message.id}/mcp-card`, {
    values: { Authorization: "secret-1" },
    agents: [message.authorMemberId],
  });
  expect(response.status).toBe(201);
  await harness.idle();

  expect(await servers()).toMatchObject([
    { name: "echo", state: "connected", tools: [{ name: "echo" }] },
  ]);
  const { agents } = mcpAccessSchema.parse(
    await harness.get(`${base}/mcp-access`),
  );
  expect(agents[0]?.mcp).toEqual([{ server: "echo" }]);
  // The agent is told, and answers, without ever seeing the token.
  expect(harness.prompts().at(-1)).toContain("prêt, 1 outil lu");
  expect(harness.prompts().join()).not.toContain("secret-1");
  const thread = await harness.state(threadId);
  expect(thread.messages.at(-1)?.bodyMd).toBe("C’est prêt.");

  const again = await harness.post(`/api/messages/${message.id}/mcp-card`, {
    values: { Authorization: "secret-1" },
    agents: [],
  });
  expect(again.status).toBe(409);
});

test("a member without the workspace right cannot accept a card", async () => {
  const { workspaceId, message } = await proposed();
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
  const response = await other.post(`/api/messages/${message.id}/mcp-card`, {
    values: { Authorization: "secret-2" },
    agents: [message.authorMemberId],
  });
  expect(response.status).toBe(403);
  const list = mcpServerListSchema.parse(
    await harness.get(`/api/workspaces/${workspaceId}/mcp-servers`),
  );
  expect(list.servers).toEqual([]);
});

test("a missing value adds nothing", async () => {
  const { workspaceId, message } = await proposed();
  const response = await harness.post(`/api/messages/${message.id}/mcp-card`, {
    values: {},
    agents: [],
  });
  expect(response.status).toBe(400);
  const list = await harness.get(`/api/workspaces/${workspaceId}/mcp-servers`);
  expect(mcpServerListSchema.parse(list).servers).toEqual([]);
});

test("a sign-in started on the card brings the human back to the chat", async () => {
  const oauth = await startMcpOAuthServer();
  const setUp = await harness.setUp(
    [
      {
        tool: {
          name: "propose_mcp_server",
          input: { title: "Carnet", remote: { url: oauth.url, auth: "oauth" } },
        },
      },
      { text: "Carnet est branché." },
    ],
    [],
    {},
  );
  const { threadId, workspaceId } = setUp;
  await harness.say(threadId, "Branche mon carnet.");
  const card = (await harness.state(threadId)).messages.find(
    (entry) => entry.card?.kind === "mcp",
  );
  const base = `/api/workspaces/${workspaceId}`;
  await harness.post(`/api/messages/${card?.id}/mcp-card`, {
    values: {},
    agents: [card?.authorMemberId],
  });
  const started = mcpConnectSchema.parse(
    await (
      await harness.post(`${base}/mcp-servers/carnet/connect`, {
        messageId: card?.id,
      })
    ).json(),
  );
  const state = new URL(started.url ?? "").searchParams.get("state");
  const back = await harness.request(
    `/api/mcp/oauth/callback?code=good-code&state=${state}`,
  );
  await harness.idle();
  expect(back.headers.get("location")).toBe(`/w/${workspaceId}/t/${threadId}`);
  const thread = await harness.state(threadId);
  expect(thread.messages.at(-1)?.bodyMd).toBe("Carnet est branché.");
  await oauth.close();
});

test("a proposal without a source goes back to the model, which fixes it", async () => {
  const broken = {
    tool: { name: "propose_mcp_server", input: { title: "Carnet" } },
  };
  const setUp = await harness.setUp(
    [broken, proposal(), { text: "Prêt." }],
    [],
    {},
  );
  await harness.say(setUp.threadId, "Branche l’écho.");
  const thread = await harness.state(setUp.threadId);
  expect(thread.runs.at(-1)?.status).not.toBe("error");
  expect(thread.messages.some((entry) => entry.card?.kind === "mcp")).toBe(
    true,
  );
  expect(harness.prompts()[1]).toContain("Carnet");
});
