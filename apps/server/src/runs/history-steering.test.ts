import { dmResponseSchema } from "@felis/shared";
import type { ModelMessage } from "ai";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { postMessage } from "../chat/post-message.ts";
import { member, message, run } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createTextWriter, type ExecuteDeps } from "./execute.ts";
import { runText } from "./journal.ts";
import { canFinishWithCard, loadUsage, pauseRun } from "./pause.ts";
import { buildPrompt } from "./prompt.ts";
import { firstCard } from "./step-results.ts";
import { completeCall, recordCall } from "./tool-calls.ts";
import { cardAsText } from "./tool-guide.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>> | undefined;
afterEach(async () => {
  await server?.cleanup();
  server = undefined;
});

async function dmScene() {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const mokaMemberId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  return { ws, humanId, mokaMemberId, threadId: dm.threadId };
}

test("buildPrompt places held messages after the run they waited for", async () => {
  const { humanId, mokaMemberId, threadId } = await dmScene();
  if (!server) throw new Error("missing server");
  const { db } = server;
  postMessage(db, { threadId, authorMemberId: humanId, bodyMd: "Météo ?" });
  const held = postMessage(db, {
    threadId,
    authorMemberId: humanId,
    bodyMd: "Je suis à Coulommiers",
    during: { runId: "r1", delivery: "later" },
  });
  const reply = postMessage(db, {
    threadId,
    authorMemberId: mokaMemberId,
    bodyMd: "Météo à Nantes.",
    runId: "r1",
    card: {
      kind: "html",
      title: "Météo Nantes",
      summary: "Prévisions 7 jours pour Nantes",
      html: "<p>Nantes</p>",
    },
  });
  db.update(message)
    .set({ deliveredAt: new Date(reply.createdAt) })
    .where(eq(message.id, held.id))
    .run();

  const prompt = buildPrompt(db, {
    threadId,
    agentMemberId: mokaMemberId,
    runId: "r2",
    file: {
      header: {
        name: "Moka",
        handle: "moka",
        description: "",
        appearance: {
          hue: 20,
          style: "classic",
          tone: "bright",
          pattern: "solid",
          eyes: "dark",
          mood: "neutral",
          head: "none",
          face: "none",
          neck: "none",
          accent: 200,
        },
        provider: "deepseek",
        model: "deepseek-chat",
        access: "ask",
      },
      body: "Tu es Moka.",
    },
    steps: [],
  });
  expect(prompt.messages).toHaveLength(3);
  expect(prompt.messages[1]?.role).toBe("assistant");
  expect(String(prompt.messages[1]?.content)).toContain("[felis]");
  expect(String(prompt.messages[1]?.content)).toContain(
    "Prévisions 7 jours pour Nantes",
  );
  expect(prompt.messages[2]?.role).toBe("user");
  expect(String(prompt.messages[2]?.content)).toContain(
    "Je suis à Coulommiers",
  );
});

test("cardAsText formats html cards neutrally in third person", () => {
  const text = cardAsText(
    {
      kind: "html",
      title: "Météo",
      summary: "Pluie samedi",
      html: "<p>hi</p>",
    },
    "fr",
  );
  expect(text).toContain("[felis]");
  expect(text).toContain("« Météo »");
  expect(text).toContain("Pluie samedi");
});

test("firstCard ignores cards emitted before a human steer", () => {
  const appearance = {
    hue: 20,
    style: "classic" as const,
    tone: "bright" as const,
    pattern: "solid" as const,
    eyes: "dark" as const,
    mood: "neutral" as const,
    head: "none" as const,
    face: "none" as const,
    neck: "none" as const,
    accent: 200,
  };
  const steps: ModelMessage[] = [
    {
      role: "assistant",
      content: [
        {
          type: "tool-call",
          toolCallId: "c1",
          toolName: "show_html",
          input: { title: "Nantes", html: "<p>Nantes</p>" },
        },
      ],
    },
    { role: "user", content: "Je suis à Coulommiers" },
  ];
  expect(firstCard(steps, { memberId: "m1", appearance })).toBeUndefined();
});

test("createTextWriter separates text across steps without gluing sentences", async () => {
  const { ws, mokaMemberId, threadId } = await dmScene();
  if (!server) throw new Error("missing server");
  const { db } = server;
  db.insert(run)
    .values({
      id: "r-sep",
      threadId,
      agentMemberId: mokaMemberId,
      status: "running",
      providerId: "p1",
      model: "m1",
      startedAt: new Date(),
    })
    .run();
  const deps = { db, notify: () => undefined } as unknown as ExecuteDeps;
  const job = {
    runId: "r-sep",
    threadId,
    workspaceId: ws,
    agentMemberId: mokaMemberId,
  };
  const first = createTextWriter(deps, job, "");
  first.push("Première étape.");
  first.flush();
  const second = createTextWriter(deps, job, runText(db, "r-sep"));
  second.push("Deuxième étape.");
  second.flush();
  expect(runText(db, "r-sep")).toBe("Première étape.\n\nDeuxième étape.");
});

test("pauseRun preserves usage and canFinishWithCard finishes after silent remember", async () => {
  const { ws, mokaMemberId, threadId } = await dmScene();
  if (!server) throw new Error("missing server");
  const { db } = server;
  db.insert(run)
    .values({
      id: "r-use",
      threadId,
      agentMemberId: mokaMemberId,
      status: "running",
      providerId: "p1",
      model: "m1",
      startedAt: new Date(),
    })
    .run();
  const job = {
    runId: "r-use",
    threadId,
    workspaceId: ws,
    agentMemberId: mokaMemberId,
  };
  pauseRun(db, job, undefined, { inputTokens: 1200, outputTokens: 80 });
  expect(loadUsage(db, "r-use")).toEqual({
    inputTokens: 1200,
    outputTokens: 80,
  });

  const call = recordCall(db, {
    runId: "r-use",
    threadId,
    callId: "tc-1",
    toolName: "remember",
    input: { text: "Aime le thé", type: "permanent" },
    summary: "Aime le thé",
    verdict: "allow",
  });
  completeCall(db, call.id, {
    forModel: "ok",
    display: "ok",
    exitCode: null,
    failed: false,
  });
  const deps = { db } as unknown as ExecuteDeps;
  const step = {
    usage: undefined,
    card: { kind: "html" as const, html: "<p>ok</p>" },
    calls: [{ toolCallId: "tc-1", toolName: "remember", input: {} }],
    messages: [],
  };
  expect(canFinishWithCard(deps, job, step)).toBe(true);
});
