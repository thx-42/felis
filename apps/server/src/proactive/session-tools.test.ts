import { dmResponseSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { openDmAt } from "../chat/dms.ts";
import { postMessage } from "../chat/post-message.ts";
import { member, user } from "../db/schema.ts";
import { hiddenThread } from "./hidden-thread.ts";
import { sessionTool } from "./session-tools.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setup() {
  server = await createSignedInApp();
  const { ws, agentId, humanId } = await workspaceWithMoka(server);
  const find = (id: string) =>
    server.db.select().from(member).where(eq(member.id, id)).get();
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  // Resuming needs the active mode; discreet is the default.
  await server.browser.post(`/api/agents/${agentId}/idle-review`, {
    mode: "active",
  });
  return {
    ws,
    agentId,
    mokaId,
    humanId,
    userId: find(humanId)?.userId ?? "",
    dm,
  };
}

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

test("a review for one human never reads or resumes another human's DM", async () => {
  const { ws, agentId, mokaId, humanId, userId } = await setup();
  const now = new Date();
  server.db
    .insert(user)
    .values({
      id: "bob",
      name: "Bob",
      email: "bob@test.invalid",
      handle: "bob",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  server.db
    .insert(member)
    .values({
      id: "member-bob",
      workspaceId: ws,
      userId: "bob",
      role: "member",
    })
    .run();
  const bobDm = openDmAt(server.db, "bob", agentId, ws);
  postMessage(server.db, {
    threadId: bobDm.threadId,
    authorMemberId: "member-bob",
    bodyMd: "Bob's private plan, can you finish it?",
  });
  const aliceReview = hiddenThread(server.db, {
    userId,
    humanMemberId: humanId,
    agentId,
    locale: "fr",
  });
  const call = (threadId: string, name: string, input: object) =>
    sessionTool(
      {
        db: server.db,
        workspaceId: ws,
        agentMemberId: mokaId,
        threadId,
        resumeThread: () => undefined,
      },
      name,
      input,
    );

  const read = { threadId: bobDm.threadId };
  expect(call(aliceReview.id, "read_thread", read).failed).toBe(true);
  expect(call(aliceReview.id, "list_recent_sessions", {}).text).not.toContain(
    bobDm.threadId,
  );
  expect(
    call(aliceReview.id, "resume_thread", { ...read, note: "Finish it." })
      .failed,
  ).toBe(true);
  // Outside a review thread, even its own conversations stay closed.
  expect(call(bobDm.threadId, "read_thread", read).failed).toBe(true);
});
