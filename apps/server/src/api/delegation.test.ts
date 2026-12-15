// Agents hand a task to a temporary sub-agent (T13).
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { provider, providerSideUsage, run } from "../db/schema.ts";
import { totals } from "../runs/stats.ts";
import {
  bash,
  cleanUp,
  delegate,
  onItsKey,
  post,
  server,
  setUp,
  state,
  until,
} from "./testing-delegation.ts";

afterEach(cleanUp);

test("a sub-agent works on the same computer and reports back", async () => {
  const { threadId, home, allow, script } = await setUp([
    delegate("deepseek"),
    bash("echo oui > fait.txt"),
    { text: "Fichier écrit." },
    { text: "C’est fait." },
  ]);
  expect((await allow(onItsKey)).status).toBe(200);
  await post(threadId, "Délègue.");
  await server.runs.idle();
  const thread = await state(threadId);
  const [parent, child] = thread.toolCalls;
  expect(parent).toMatchObject({
    toolName: "delegate_task",
    status: "done",
    output: "Fichier écrit.",
    source: { server: "deepseek" },
  });
  expect(child).toMatchObject({
    toolName: "bash",
    status: "done",
    parentId: parent?.id,
  });
  expect(await readFile(join(home, "fait.txt"), "utf8")).toBe("oui\n");
  expect(thread.messages.at(-1)?.bodyMd).toBe("C’est fait.");
  // The sub-agent sees its task, not the conversation, and cannot delegate.
  expect(script().prompts[1]).toContain("sous-agent temporaire");
  expect(script().prompts[1]).not.toContain("Délègue.");
  expect(script().prompts[3]).toContain("Fichier écrit.");
});

test("its actions wait for the same approval as the agent's", async () => {
  const { threadId, home, allow } = await setUp(
    [
      delegate("deepseek"),
      bash("touch fait.txt"),
      { text: "Rapport." },
      { text: "Fini." },
    ],
    "ask",
  );
  await allow(onItsKey);
  await post(threadId, "Délègue.");
  const waiting = await until(
    () => state(threadId),
    (s) => s.runs.at(-1)?.status === "waiting",
  );
  const child = waiting.toolCalls[1];
  expect(child?.status).toBe("pending");
  await expect(readFile(join(home, "fait.txt"))).rejects.toThrow();
  await server.browser.post(`/api/tool-calls/${child?.id}/decision`, {
    decision: "allow",
  });
  await server.runs.idle();
  const after = await state(threadId);
  expect(after.toolCalls.map((call) => call.status)).toEqual(["done", "done"]);
  expect(after.messages.at(-1)?.bodyMd).toBe("Fini.");
  await readFile(join(home, "fait.txt"));
});

test("only a provider a human ticked can be delegated to", async () => {
  const { threadId, computers, allow } = await setUp([
    delegate("chatgpt"),
    { text: "Tant pis." },
  ]);
  expect((await allow([{ provider: "inconnu", model: "m" }])).status).not.toBe(
    200,
  );
  await allow(onItsKey);
  await post(threadId, "Délègue à ChatGPT.");
  await server.runs.idle();
  expect((await state(threadId)).toolCalls[0]?.status).not.toBe("done");
  expect(computers.calls).toEqual([]);
});

test("a ChatGPT sub-agent gets the computer tools only", async () => {
  const { threadId, codexHome, allow } = await setUp([
    delegate("chatgpt"),
    { text: "Reçu." },
  ]);
  await writeFile(
    join(codexHome, "fake-script.json"),
    JSON.stringify([
      { say: "Je regarde." },
      { tool: "bash", arguments: { command: "echo codex" } },
      { say: "Rapport de Codex." },
    ]),
  );
  await allow([{ provider: "chatgpt", model: "gpt-test" }]);
  await post(threadId, "Délègue.");
  await server.runs.idle();
  const thread = await state(threadId);
  expect(thread.toolCalls).toMatchObject([
    { output: "Rapport de Codex.", status: "done" },
    { toolName: "bash", output: "codex\n" },
  ]);
  const log = await readFile(join(codexHome, "fake-log.jsonl"), "utf8");
  const started = log.split("\n").find((line) => line.includes("thread/start"));
  expect(started).toContain('"ephemeral":true');
  expect(started).toContain('"name":"edit_file"');
  expect(started).not.toContain("delegate_task");
  expect(started).not.toContain("ask_user");
});

test("a delegation's tokens count in the monthly cap: the next turn is refused", async () => {
  const { threadId, allow } = await setUp([
    delegate("deepseek"),
    { text: "Rapport." },
    { text: "Fini." },
  ]);
  await allow(onItsKey);
  await post(threadId, "Délègue.");
  await server.runs.idle();
  const sub = server.db.select().from(providerSideUsage).all();
  expect(sub).toContainEqual(
    expect.objectContaining({ inputTokens: 12, outputTokens: 3 }),
  );
  // The turns alone stay under the cap; with the sub-agent, it is reached.
  const turns = totals(server.db.select().from(run).all());
  const cap = turns.inputTokens + turns.outputTokens + 1;
  server.db
    .update(provider)
    .set({ monthlyTokenCap: cap })
    .where(eq(provider.name, "deepseek"))
    .run();
  await post(threadId, "Encore ?");
  await server.runs.idle();
  const refused = (await state(threadId)).runs.at(-1);
  expect(refused?.status).toBe("error");
  expect(refused?.error).toContain(`plafond de ${cap} jetons`);
});

test("rejects an unadvertised screen call from a sub-agent", async () => {
  const { threadId, computers, allow } = await setUp([
    delegate("deepseek"),
    { tool: { name: "screen_click", input: { x: 1, y: 2 } } },
    { text: "Impossible." },
    { text: "Fini." },
  ]);
  await allow(onItsKey);
  await post(threadId, "Délègue.");
  await server.runs.idle();
  expect(
    (await state(threadId)).toolCalls.map((call) => call.toolName),
  ).toEqual(["delegate_task"]);
  expect(computers.calls).toEqual([]);
});
