// Which agent words reach the human's phone: private messages and approvals.
import { dmResponseSchema } from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { member, run, thread, toolCall, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createAgentNotices } from "./agent-notices.ts";
import type { PushNotice } from "./pusher.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function monologue(threadId: string, authorMemberId: string): void {
  for (let index = 0; index < 55; index += 1) {
    postMessage(server.db, {
      threadId,
      authorMemberId,
      bodyMd: `Étape ${index}`,
    });
  }
}

test("a private message and an approval notify the human, a hidden thread does not", async () => {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const teo = server.db.select({ id: user.id }).from(user).get()?.id;
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const sent: { userId: string; notice: PushNotice }[] = [];
  const notices = createAgentNotices({
    db: server.db,
    pusher: {
      notifyUser: async (userId, notice) => void sent.push({ userId, notice }),
    },
  });
  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: mokaId,
    bodyMd: "Le disque est plein.",
  });
  notices.spoke(dm.threadId, mokaId);
  expect(sent).toEqual([
    {
      userId: teo,
      notice: expect.objectContaining({
        title: "@moka t’a écrit",
        body: "Le disque est plein.",
        url: `/w/${ws}/t/${dm.threadId}`,
      }),
    },
  ]);

  const hidden = newId();
  server.db
    .insert(thread)
    .values({
      id: hidden,
      channelId: dm.channelId,
      title: "Heartbeat",
      hidden: true,
      createdByMemberId: humanId,
      createdAt: new Date(),
    })
    .run();
  notices.spoke(hidden, mokaId);
  expect(sent).toHaveLength(1);

  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Supprime les logs.",
  });
  // A long agent monologue does not hide the human the approval is for.
  monologue(dm.threadId, mokaId);
  notices.onTurn(
    {
      runId: "r1",
      threadId: dm.threadId,
      workspaceId: ws,
      agentMemberId: mokaId,
    },
    "waiting",
  );
  expect(sent.at(-1)?.notice.title).toBe("@moka attend ton accord");
});

/** A run waiting in a private thread, and what its notices send. */
async function waitingRun() {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  const memberOf = (where: ReturnType<typeof eq>) =>
    server.db.select({ id: member.id }).from(member).where(where).get()?.id ??
    "";
  const mokaId = memberOf(eq(member.agentId, agentId));
  const humanId = memberOf(isNotNull(member.userId));
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const sent: PushNotice[] = [];
  const notices = createAgentNotices({
    db: server.db,
    pusher: { notifyUser: async (_userId, notice) => void sent.push(notice) },
  });
  const job = {
    runId: "r1",
    threadId: dm.threadId,
    workspaceId: ws,
    agentMemberId: mokaId,
  };
  server.db
    .insert(run)
    .values({
      id: "r1",
      threadId: dm.threadId,
      agentMemberId: mokaId,
      status: "waiting",
      providerId: "",
      model: "m",
      startedAt: new Date(),
    })
    .run();
  const call = (id: string, summary: string) =>
    server.db
      .insert(toolCall)
      .values({
        id,
        runId: "r1",
        threadId: dm.threadId,
        callId: id,
        toolName: "project_bash",
        inputJson: {},
        summary,
        verdict: "ask",
        status: "pending",
        startedAt: new Date(),
      })
      .run();
  const asked = (text: string) => {
    postMessage(server.db, {
      threadId: dm.threadId,
      authorMemberId: humanId,
      bodyMd: text,
    });
    notices.onTurn(job, "waiting");
    return sent.at(-1);
  };
  return { call, asked };
}

test("an approval carries its two buttons when one call waits, and none when several do", async () => {
  const { call, asked } = await waitingRun();
  call("c1", "pnpm test --filter api");
  expect(asked("Teste.")).toMatchObject({
    body: "pnpm test --filter api",
    approval: { toolCallId: "c1", allow: "Autoriser", deny: "Refuser" },
  });
  call("c2", "rm -rf build");
  expect(asked("Et nettoie.")?.approval).toBeUndefined();
});

test("a login blocked by the guard reaches the human, even from a hidden thread", async () => {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const teo = server.db.select({ id: user.id }).from(user).get()?.id;
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const hidden = newId();
  server.db
    .insert(thread)
    .values({
      id: hidden,
      channelId: dm.channelId,
      title: "Heartbeat",
      hidden: true,
      createdByMemberId: humanId,
      createdAt: new Date(),
    })
    .run();
  const sent: { userId: string; notice: PushNotice }[] = [];
  const notices = createAgentNotices({
    db: server.db,
    pusher: {
      notifyUser: async (userId, notice) => void sent.push({ userId, notice }),
    },
  });
  const job = { runId: "r1", threadId: hidden, workspaceId: ws };
  notices.guardBlocked({ ...job, agentMemberId: mokaId }, "Page suspecte.");
  expect(sent).toEqual([
    {
      userId: teo,
      notice: expect.objectContaining({
        title: "Le garde a bloqué un identifiant demandé par @moka",
        body: "Page suspecte.",
      }),
    },
  ]);
});
