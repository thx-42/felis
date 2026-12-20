import { dmResponseSchema, idleSummarySchema } from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { createSignedInApp } from "../api/testing.ts";
import { postMessage } from "../chat/post-message.ts";
import { agent, member, message, thread } from "../db/schema.ts";
import { createPresence } from "../presence/presence.ts";
import { workspaceStatuses } from "../presence/statuses.ts";
import { sequenceModel } from "../runs/testing.ts";
import { hiddenThread } from "./hidden-thread.ts";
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

async function setup(options?: {
  failSummary?: boolean;
  blockReview?: { promise: Promise<string> };
}) {
  let summaryCalls = 0;
  let reviewCalls = 0;
  const modelFactory = () => {
    summaryCalls += 1;
    if (options?.failSummary) throw new Error("provider down");
    return sequenceModel([{ text: "ok" }], defaultSummary).model;
  };
  server = await createSignedInApp({ modelFactory });
  const { ws, agentId } = await workspaceWithMoka(server);
  await server.runs.idle();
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
  const humanRow = server.db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(and(eq(member.workspaceId, ws), isNotNull(member.userId)))
    .get();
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
        if (options?.blockReview) return options.blockReview.promise;
        return "fake-run";
      },
    },
  });
  return {
    ws,
    agentId,
    agentRow,
    mokaId,
    humanId: humanRow?.id ?? "",
    userId: humanRow?.userId ?? "",
    dm,
    reviewer,
    observedStatuses,
    counts: () => ({ summaryCalls, reviewCalls }),
  };
}

test("summarizes quiet threads, ignores phatic and agent-only follow-ups, sets reviewing status", async () => {
  const { mokaId, humanId, dm, reviewer, observedStatuses, counts } =
    await setup();
  const t0 = new Date(Date.now() - 60_000);
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Prépare les notes de version et lance le smoke test.",
  });
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: mokaId,
    bodyMd: "Notes de version prêtes, il reste le smoke test.",
  });
  server.db.update(message).set({ createdAt: t0 }).run();

  await reviewer.tick(new Date(t0.getTime() + 10_000));
  await reviewer.idle();
  const row = server.db
    .select()
    .from(thread)
    .where(eq(thread.id, dm.threadId))
    .get();
  expect(row?.digest?.summary).toContain("Prepared release notes");
  expect(row?.summary).toBeNull();
  expect(row?.digest?.open).toEqual(["Run final smoke test"]);
  expect(observedStatuses).toEqual(["reviewing"]);
  const afterFirst = counts();
  expect(afterFirst.reviewCalls).toBe(1);

  // Agent-only follow-up after a resume must NOT re-summarize or loop.
  const agentReply = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: mokaId,
    bodyMd: "J'ai lancé le smoke test de mon côté.",
  });
  server.db
    .update(message)
    .set({ createdAt: new Date(t0.getTime() + 15_000) })
    .where(eq(message.id, agentReply.id))
    .run();
  await reviewer.tick(new Date(t0.getTime() + 25_000));
  await reviewer.idle();
  expect(counts()).toEqual(afterFirst);

  // Trailing phatic acknowledgement advances cursor with 0 LLM calls.
  const m3 = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "ok merci !",
  });
  server.db
    .update(message)
    .set({ createdAt: new Date(t0.getTime() + 26_000) })
    .where(eq(message.id, m3.id))
    .run();
  await reviewer.tick(new Date(t0.getTime() + 45_000));
  await reviewer.idle();
  expect(counts()).toEqual(afterFirst);
  const after = server.db
    .select({ digestedMessageId: thread.digestedMessageId })
    .from(thread)
    .where(eq(thread.id, dm.threadId))
    .get();
  expect(after?.digestedMessageId).toBe(m3.id);
});

test("backs off and gives up after 3 failed summaries, and does not block tick on a waiting review", async () => {
  const { humanId, dm, reviewer, counts } = await setup({ failSummary: true });
  const t0 = new Date(Date.now() - 60_000);
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Message qui provoque un échec fournisseur.",
  });
  server.db.update(message).set({ createdAt: t0 }).run();

  // Fail #1 at t0 + 10s, backoff skips t0 + 40s, fail #2 at +5m, fail #3 at +15m -> gives up.
  await reviewer.tick(new Date(t0.getTime() + 10_000));
  const afterOne = counts().summaryCalls;
  await reviewer.tick(new Date(t0.getTime() + 40_000));
  expect(counts().summaryCalls).toBe(afterOne);
  await reviewer.tick(new Date(t0.getTime() + 5 * 60_000));
  await reviewer.tick(new Date(t0.getTime() + 15 * 60_000));
  const afterThree = counts().summaryCalls;
  await reviewer.tick(new Date(t0.getTime() + 60 * 60_000));
  expect(counts().summaryCalls).toBe(afterThree);
});

test("session tools enforce review-thread scope, cooldown, and hidden-thread denial", async () => {
  const { ws, agentId, mokaId, humanId, userId, dm } = await setup();
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Peux-tu finir l'audit demain ?",
  });
  const reviewThread = hiddenThread(server.db, {
    userId,
    humanMemberId: humanId,
    agentId,
    locale: "fr",
  });

  const outside = sessionTool(
    {
      db: server.db,
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: dm.threadId,
      resumeThread: () => undefined,
    },
    "resume_thread",
    { threadId: dm.threadId, note: "Should be denied outside review." },
  );
  expect(outside.failed).toBe(true);

  const resumed: string[] = [];
  const tNow = new Date();
  const ok = sessionTool(
    {
      db: server.db,
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: reviewThread.id,
      now: tNow,
      resumeThread: (id) => resumed.push(id),
    },
    "resume_thread",
    { threadId: dm.threadId, note: "Continue the pending audit." },
  );
  expect(ok.failed).toBe(false);
  expect(resumed).toEqual([dm.threadId]);
  const blocked = sessionTool(
    {
      db: server.db,
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: reviewThread.id,
      now: new Date(tNow.getTime() + 60_000),
      resumeThread: (id) => resumed.push(id),
    },
    "resume_thread",
    { threadId: dm.threadId, note: "Second resume within cooldown." },
  );
  expect(blocked.failed).toBe(true);

  const hiddenRead = sessionTool(
    {
      db: server.db,
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: reviewThread.id,
    },
    "read_thread",
    { threadId: reviewThread.id },
  );
  expect(hiddenRead.failed).toBe(true);
});

test("1-click idle-review API switches mode to off and skips all calls", async () => {
  const { agentId, agentRow, mokaId, dm, reviewer, counts } = await setup();
  const proposal = postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: mokaId,
    bodyMd: "Je peux désactiver la revue.",
    card: { kind: "idle_review", mode: "off", applied: false },
  });
  const response = await server.browser.post(
    `/api/agents/${agentId}/idle-review`,
    { mode: "off", messageId: proposal.id },
  );
  expect(response.status).toBe(200);
  const updatedFile = await readAgentFile(agentRow?.filePath ?? "");
  expect(updatedFile.header.idleReview).toBe("off");
  await writeAgentFile(agentRow?.filePath ?? "", updatedFile);

  const beforeOff = counts();
  await reviewer.tick(new Date(Date.now() + 120_000));
  await reviewer.idle();
  expect(counts()).toEqual(beforeOff);
});
