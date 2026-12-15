import { createAgentResponseSchema, workspaceSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import { provider, run } from "../db/schema.ts";
import { runOutcome } from "./outcome.ts";
import { scriptedModel, stallingModel } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;

afterEach(async () => {
  await server.cleanup();
});

async function until<T>(read: () => T | undefined): Promise<T> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("Nothing happened in time.");
}

async function setUp() {
  const scripts = [scriptedModel(["Salut."])];
  server = await createSignedInApp({
    modelFactory: () => scripts.shift() ?? scriptedModel(["ok"]),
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
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-secret"),
    })
    .run();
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
  const agentMemberId =
    server.db
      .select({ id: run.agentMemberId })
      .from(run)
      .where(eq(run.threadId, created.threadId ?? ""))
      .get()?.id ?? "";
  return { scripts, threadId: created.threadId ?? "", agentMemberId };
}

test("a wake queued behind an active run keeps it active and cancellable", async () => {
  const { scripts, threadId, agentMemberId } = await setUp();
  scripts.push(stallingModel("Je travaille"));
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Longue tâche.",
  });
  const firstId = await until(() => server.runs.runningIn(threadId));
  scripts.push(scriptedModel(["Réveil."]));
  const waking = server.runs.work(threadId, agentMemberId);
  expect(server.runs.runningIn(threadId)).toBe(firstId);
  await server.runs.cancel(firstId);
  const wakeId = await waking;
  expect(wakeId).not.toBe(firstId);
  const first = server.db.select().from(run).where(eq(run.id, firstId)).get();
  expect(first?.status).toBe("cancelled");
  expect(runOutcome(server.db, wakeId)).toMatchObject({
    status: "done",
    reply: "Réveil.",
  });
});
