import { dmResponseSchema, idleSummarySchema } from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { readAgentFile } from "../agents/agent-store.ts";
import { createSignedInApp } from "../api/testing.ts";
import { postMessage } from "../chat/post-message.ts";
import { agent, member, message, thread } from "../db/schema.ts";
import { createPresence } from "../presence/presence.ts";
import { workspaceStatuses } from "../presence/statuses.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createIdleReviewer } from "./idle-review.ts";
import { sessionTool } from "./session-tools.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const defaultSummary = idleSummarySchema.parse({
  title: "Deploy check",
  summary: "Prepared release notes, tests still pending.",
  done: ["Drafted release notes"],
  open: ["Run final smoke test"],
  canContinueAlone: true,
});

async function setup() {
  let summaryCalls = 0;
  let reviewCalls = 0;
  const modelFactory = () => {
    summaryCalls += 1;
    return sequenceModel([{ text: "ok" }], defaultSummary).model;
  };
  server = await createSignedInApp({ modelFactory });
  const { ws, agentId } = await workspaceWithMoka(server);
  const agentRow = server.db
    .select()
    .from(agent)
    .where(eq(agent.id, agentId))
    .get();
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const humanId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), isNotNull(member.userId)))
      .get()?.id ?? "";
  await server.runs.idle();
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  summaryCalls = 0;
  const observedStatuses: string[] = [];
  const presence = createPresence(server.db);
  const reviewer = createIdleReviewer({
    db: server.db,
    vault: server.vault,
    modelFactory,
    logger: pino({ level: "silent" }),
    notify: () => undefined,
    threadIdleMs: 1_000,
    agentIdleMs: 2_000,
    runs: {
      async work() {
        reviewCalls += 1;
        const statuses = await workspaceStatuses(
          { db: server.db, presence, reviewing: reviewer.reviewing },
          ws,
        );
        observedStatuses.push(statuses[mokaId] ?? "missing");
        return "fake-run";
      },
    },
  });
  return {
    ws,
    agentId,
    agentRow,
    mokaId,
    humanId,
    dm,
    reviewer,
    observedStatuses,
    counts: () => ({ summaryCalls, reviewCalls }),
  };
}

test("summarizes quiet threads, ignores trailing phatic noise, sets reviewing status, and does not loop", async () => {
  const { mokaId, humanId, dm, reviewer, observedStatuses, counts } =
    await setup();
  const t0 = new Date(Date.now() - 60_000);
  const m1 = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Prépare les notes de version et lance le smoke test.",
  });
  const m2 = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: mokaId,
    bodyMd: "Notes de version prêtes, il reste le smoke test.",
  });
  // Backdate all messages (including #general's greeting) so the agent is idle.
  server.db.update(message).set({ createdAt: t0 }).run();
  expect(m1.id).toBeTruthy();
  expect(m2.id).toBeTruthy();

  await reviewer.tick(new Date(t0.getTime() + 10_000));
  const row = server.db
    .select()
    .from(thread)
    .where(eq(thread.id, dm.threadId))
    .get();
  expect(row?.summary).toContain("Prepared release notes");
  expect(row?.summaryJson?.open).toEqual(["Run final smoke test"]);
  expect(observedStatuses).toEqual(["reviewing"]);
  const afterFirst = counts();
  expect(afterFirst.summaryCalls).toBeGreaterThanOrEqual(1);
  expect(afterFirst.reviewCalls).toBe(1);

  // Second tick with no new messages spends 0 tokens and does not loop.
  await reviewer.tick(new Date(t0.getTime() + 20_000));
  expect(counts()).toEqual(afterFirst);

  // Trailing phatic acknowledgement advances cursor with 0 LLM calls.
  const m3 = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "ok merci !",
  });
  server.db
    .update(message)
    .set({ createdAt: new Date(t0.getTime() + 21_000) })
    .where(eq(message.id, m3.id))
    .run();
  await reviewer.tick(new Date(t0.getTime() + 40_000));
  expect(counts()).toEqual(afterFirst);
  const after = server.db
    .select({ summarizedMessageId: thread.summarizedMessageId })
    .from(thread)
    .where(eq(thread.id, dm.threadId))
    .get();
  expect(after?.summarizedMessageId).toBe(m3.id);
});

test("session tools inspect and resume a thread, and 1-click idle-review API switches mode", async () => {
  const { ws, agentId, agentRow, mokaId, humanId, dm } = await setup();
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Peux-tu finir l'audit demain ?",
  });

  const listed = sessionTool(
    { db: server.db, workspaceId: ws, agentMemberId: mokaId },
    "list_recent_sessions",
    { limit: 5 },
  );
  expect(listed.failed).toBe(false);
  expect(listed.text).toContain(dm.threadId);

  const read = sessionTool(
    { db: server.db, workspaceId: ws, agentMemberId: mokaId },
    "read_thread",
    { threadId: dm.threadId },
  );
  expect(read.failed).toBe(false);
  expect(read.text).toContain("finir l'audit");

  const resumed: string[] = [];
  const res = sessionTool(
    {
      db: server.db,
      workspaceId: ws,
      agentMemberId: mokaId,
      resumeThread: (threadId) => resumed.push(threadId),
    },
    "resume_thread",
    { threadId: dm.threadId, note: "Continue the pending audit." },
  );
  expect(res.failed).toBe(false);
  expect(resumed).toEqual([dm.threadId]);

  // Switch agent to discreet via the 1-click endpoint: resume_thread is now refused.
  const proposal = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: mokaId,
    bodyMd: "Je peux passer en mode discret.",
    card: { kind: "idle_review", mode: "discreet", applied: false },
  });
  const response = await server.browser.post(
    `/api/agents/${agentId}/idle-review`,
    { mode: "discreet", messageId: proposal.id },
  );
  expect(response.status).toBe(200);
  const updatedFile = await readAgentFile(agentRow?.filePath ?? "");
  expect(updatedFile.header.idleReview).toBe("discreet");

  const denied = sessionTool(
    { db: server.db, workspaceId: ws, agentMemberId: mokaId },
    "resume_thread",
    { threadId: dm.threadId, note: "Try resuming in discreet mode." },
  );
  expect(denied.failed).toBe(true);
});
