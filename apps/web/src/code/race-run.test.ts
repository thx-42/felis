import type { CreateProjectSession, ProjectSession } from "@felis/shared";
import { expect, test } from "vitest";
import { runRace } from "./race-run.ts";

function createdSession(
  id: string,
  body: CreateProjectSession,
): ProjectSession {
  return {
    id,
    projectId: "p1",
    threadId: `thread-${id}`,
    agentMemberId: body.agentMemberId,
    title: body.title,
    branch: `session/${id}`,
    baseBranch: "main",
    path: `/workspace/.felis/sessions/${id}`,
    state: "active",
    responder: body.responder ?? { kind: "agent" },
    mode: "edits",
    activity: "idle",
    cardId: null,
    createdAt: "2026-12-08T10:00:00.000Z",
  };
}

test("one request starts three conversations, each on its own branch", async () => {
  const bodies: CreateProjectSession[] = [];
  const sent: { threadId: string; text: string }[] = [];
  const result = await runRace(
    {
      text: "Ajoute un menu",
      files: [],
      agentMemberId: "m1",
      title: "Ajoute un menu",
      choices: [
        { responder: { kind: "agent" }, label: "Moka" },
        {
          responder: {
            kind: "model",
            provider: "deepseek",
            model: "deepseek-chat",
          },
          label: "DeepSeek",
        },
        {
          responder: {
            kind: "model",
            provider: "claude",
            model: "claude-opus",
          },
          label: "Claude",
        },
      ],
    },
    {
      async createSession(body) {
        bodies.push(body);
        return createdSession(`s${bodies.length}`, body);
      },
      async sendFirst(session, text) {
        sent.push({ threadId: session.threadId, text });
      },
      explain: String,
    },
  );

  expect(bodies).toHaveLength(3);
  expect(bodies.every((body) => body.ownBranch)).toBe(true);
  expect(
    new Set(bodies.map((body) => JSON.stringify(body.responder))).size,
  ).toBe(3);
  expect(sent).toEqual([
    { threadId: "thread-s1", text: "Ajoute un menu" },
    { threadId: "thread-s2", text: "Ajoute un menu" },
    { threadId: "thread-s3", text: "Ajoute un menu" },
  ]);
  expect(result.sessions).toHaveLength(3);
  expect(result.runners.map((runner) => runner.label)).toEqual([
    "Moka",
    "DeepSeek",
    "Claude",
  ]);
});

test("a responder that cannot start does not stop the others", async () => {
  const choice = (label: string) => ({
    responder: { kind: "agent" } as const,
    label,
  });
  const plan = {
    text: "Ajoute un menu",
    files: [],
    agentMemberId: "m1",
    title: "Ajoute un menu",
    choices: [choice("Moka"), choice("Pixel")],
  };
  let calls = 0;
  const deps = (failing: (call: number) => boolean) => ({
    async createSession(body: CreateProjectSession) {
      calls += 1;
      if (failing(calls)) throw new Error("full");
      return createdSession(`s${calls}`, body);
    },
    sendFirst: async () => undefined,
    explain: (error: unknown) => (error as Error).message,
  });
  const result = await runRace(
    plan,
    deps((call) => call === 1),
  );
  expect(result.runners.map(({ label }) => label)).toEqual(["Pixel"]);
  expect(result.missed).toEqual([{ label: "Moka", message: "full" }]);
  await expect(
    runRace(
      plan,
      deps(() => true),
    ),
  ).rejects.toThrow("full");
});
