// What the panel and « Today » keep in reach, whatever others write.
import { activitySchema, dmResponseSchema, panelSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { openDmAt } from "../chat/dms.ts";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { member, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

/** One's private chat with Moka, asked once, and another human beside. */
async function asked(steps: ScriptedStep[]) {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const { ws, agentId } = await workspaceWithMoka(server);
  const { threadId } = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  script = sequenceModel(steps);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Fais un rapport.",
  });
  await server.runs.idle();
  const now = new Date();
  const lina = { userId: newId(), memberId: newId() };
  server.db
    .insert(user)
    .values({
      id: lina.userId,
      name: "Lina",
      email: "lina@example.test",
      handle: "lina",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  server.db
    .insert(member)
    .values({
      id: lina.memberId,
      workspaceId: ws,
      userId: lina.userId,
      role: "member",
    })
    .run();
  return { ws, agentId, threadId, lina };
}

test("someone else’s private chat never crowds out one’s own activity", async () => {
  const { ws, agentId, threadId, lina } = await asked([
    { text: "Voici ton rapport." },
  ]);
  const theirs = openDmAt(server.db, lina.userId, agentId, ws);
  for (let index = 0; index < 201; index++) {
    postMessage(server.db, {
      threadId: theirs.threadId,
      authorMemberId: lina.memberId,
      bodyMd: "Privé.",
    });
  }
  const seen = activitySchema.parse(
    await (await server.browser.get("/api/panel/activity")).json(),
  );
  expect(seen.map((item) => item.excerpt)).toContain("Voici ton rapport.");
  expect(seen.map((item) => item.excerpt)).not.toContain("Privé.");
  const threads = seen.map((item) => item.threadId);
  expect(threads).toContain(threadId);
  expect(threads).not.toContain(theirs.threadId);
});

test("a question stays in the panel when others write after it", async () => {
  const { threadId, lina } = await asked([
    { tool: { name: "ask_user", input: { question: "Markdown ou CSV ?" } } },
  ]);
  postMessage(server.db, {
    threadId,
    authorMemberId: lina.memberId,
    bodyMd: "Je passe.",
  });
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const panel = panelSchema.parse(
    await (await server.browser.get(`/api/panel?since=${since}`)).json(),
  );
  expect(panel.needs).toMatchObject([
    { kind: "question", threadId, question: "Markdown ou CSV ?" },
  ]);
});
