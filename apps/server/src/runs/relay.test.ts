// A full account hands the turn to the next one the space chose, or waits.
import { aiSettingsViewSchema, dmResponseSchema } from "@felis/shared";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { desc, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { provider, run } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { scriptedModel } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const refused = () =>
  new MockLanguageModelV4({
    doStream: async () => {
      throw new APICallError({
        message: "Out of credits",
        url: "https://example.test",
        requestBodyValues: {},
        statusCode: 402,
        isRetryable: false,
      });
    },
  });

async function setup() {
  const asked: string[] = [];
  let full = false;
  server = await createSignedInApp({
    modelFactory: ({ providerName, modelId }) => {
      asked.push(`${providerName} ${modelId}`);
      if (full && providerName === "deepseek") return refused();
      return scriptedModel(["Salut."]);
    },
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const own = server.db
    .select()
    .from(provider)
    .where(eq(provider.name, "deepseek"))
    .get();
  if (!own) throw new Error("no provider");
  server.db
    .insert(provider)
    .values({ ...own, id: "backup-id", name: "backup" })
    .run();
  const { threadId } = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.runs.idle();
  const settle = async (settings: object) =>
    aiSettingsViewSchema.parse(
      await (
        await server.browser.get(`/api/workspaces/${ws}/ai-settings`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(settings),
        })
      ).json(),
    );
  const say = async (bodyMd: string) => {
    asked.length = 0;
    await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
    await server.runs.idle();
    const last = server.db
      .select()
      .from(run)
      .where(eq(run.threadId, threadId))
      .orderBy(desc(run.id))
      .get();
    return { status: last?.status, model: last?.model, asked: [...asked] };
  };
  return { agentId, own, settle, say, fill: () => (full = true) };
}

const relay = [{ provider: "backup", model: "small-one" }];

test("without a relay, a full account ends the turn", async () => {
  const { say, fill } = await setup();
  fill();
  const turn = await say("Bonjour");
  expect(turn.status).toBe("error");
  expect(turn.asked.some((one) => one.startsWith("backup"))).toBe(false);
});

test("a full account hands over at once, then is left alone for a while", async () => {
  const { say, fill, settle } = await setup();
  await settle({ relay });
  expect((await say("Bonjour")).model).toBe("deepseek-chat");
  fill();
  const first = await say("Encore");
  expect(first).toMatchObject({ status: "done", model: "small-one" });
  expect(first.asked[0]).toBe("deepseek deepseek-chat");
  const second = await say("Et encore");
  expect(second).toMatchObject({ status: "done", model: "small-one" });
  expect(second.asked).not.toContain("deepseek deepseek-chat");
});

test("an account at its monthly cap hands over without being asked", async () => {
  const { say, settle, own } = await setup();
  await settle({ relay });
  server.db
    .update(provider)
    .set({ monthlyTokenCap: 1 })
    .where(eq(provider.id, own.id))
    .run();
  const turn = await say("Bonjour");
  expect(turn).toMatchObject({ status: "done", model: "small-one" });
});

test("an agent at its own cap starts no new turn", async () => {
  const { say, settle, agentId } = await setup();
  await say("Bonjour");
  const view = await settle({ agentCaps: { [agentId]: 1 } });
  expect(view.usedByAgent[agentId]).toBeGreaterThan(1);
  const turn = await say("Encore");
  expect(turn).toMatchObject({ status: "error", asked: [] });
});

test("at the space's spending cap, only accounts billed by use stop", async () => {
  const { say, settle, own } = await setup();
  await say("Bonjour");
  server.db
    .update(provider)
    .set({ inputPricePerMillion: 1000, outputPricePerMillion: 1000 })
    .where(eq(provider.id, own.id))
    .run();
  const view = await settle({ spendCap: 0.0001 });
  expect(view.spent).toBeGreaterThan(0.0001);
  expect(await say("Encore")).toMatchObject({ status: "error", asked: [] });
  server.db
    .update(provider)
    .set({ monthlyPrice: 20 })
    .where(eq(provider.id, "backup-id"))
    .run();
  await settle({ spendCap: 0.0001, relay });
  expect(await say("Et là")).toMatchObject({
    status: "done",
    model: "small-one",
  });
});
