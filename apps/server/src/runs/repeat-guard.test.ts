import { aiSettingsSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { member, run } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { saveAiSettings } from "../providers/ai-settings.ts";
import { withSlot } from "./delegate/slots.ts";
import { repeats } from "./repeat-guard.ts";
import { completeCall, recordCall } from "./tool-calls.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setup() {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  await server.browser.post(`/api/agents/${agentId}/dm`, {});
  await server.runs.idle();
  const seat = server.db
    .select()
    .from(member)
    .where(eq(member.agentId, agentId))
    .get();
  const turn = server.db.select().from(run).get();
  if (!seat || !turn) throw new Error("no turn");
  const job = { runId: turn.id, agentMemberId: seat.id };
  const call = { toolName: "bash", input: { command: "ls" } };
  const did = (result: string) => {
    const row = recordCall(server.db, {
      ...job,
      ...call,
      threadId: turn.threadId,
      callId: "call",
      summary: "ls",
      verdict: "allow",
    });
    completeCall(server.db, row.id, {
      forModel: result,
      display: result,
      exitCode: 0,
      failed: false,
    });
  };
  return { ws, job, call, did };
}

test("refuses the same call once it repeats, then stops the agent", async () => {
  const { job, call, did } = await setup();
  for (let index = 0; index < 5; index += 1) did("a.txt");
  expect(repeats(server.db, job, call)).toBe(false);
  did("a.txt");
  expect(repeats(server.db, job, call)).toBe(true);
  expect(repeats(server.db, job, { ...call, input: { command: "pwd" } })).toBe(
    false,
  );
  for (let index = 0; index < 4; index += 1) did("a.txt");
  expect(() => repeats(server.db, job, call)).toThrow(/bash/);
});

test("lets a call repeat while its result changes, or when the space says so", async () => {
  const { ws, job, call, did } = await setup();
  for (let index = 0; index < 8; index += 1) did(`step ${index}`);
  expect(repeats(server.db, job, call)).toBe(false);
  for (let index = 0; index < 10; index += 1) did("same");
  saveAiSettings(server.db, ws, aiSettingsSchema.parse({ cutLoops: false }));
  expect(repeats(server.db, job, call)).toBe(false);
});

test("runs no more sub-agents at once than the space allows", async () => {
  const { ws, job } = await setup();
  saveAiSettings(server.db, ws, aiSettingsSchema.parse({ subAgents: 2 }));
  let now = 0;
  let most = 0;
  const { signal } = new AbortController();
  const work = async () => {
    most = Math.max(most, ++now);
    await new Promise((resolve) => setTimeout(resolve, 5));
    now -= 1;
  };
  await Promise.all(
    Array.from({ length: 5 }, () => withSlot(server.db, job, signal, work)),
  );
  expect({ most, now }).toEqual({ most: 2, now: 0 });
});
