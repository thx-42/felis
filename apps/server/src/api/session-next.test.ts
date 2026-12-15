import { projectSessionSchema, z } from "@felis/shared";
import { eq, isNotNull, sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { agent, member, run } from "../db/schema.ts";
import { type AgentSetup, startWithAgent } from "./project-agent-testing.ts";

let started: AgentSetup | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
});

test("/new opens a session with the same defaults", async () => {
  const { setup, base } = await startWithAgent("edit", [{ text: "Ok." }]);
  started = setup;
  await setup.sh("git add -A && git commit -qm départ --allow-empty");
  const { browser, db } = setup.server;

  const agentMemberId = db
    .select({ id: member.id })
    .from(member)
    .where(isNotNull(member.agentId))
    .get()?.id;
  const first = projectSessionSchema.parse(
    await (
      await browser.post(`${base}/sessions`, {
        agentMemberId,
        title: "Choix du créneau",
        mode: "auto",
        responder: {
          kind: "model",
          provider: "deepseek",
          model: "deepseek-reasoner",
          effort: "high",
        },
      })
    ).json(),
  );
  const made = await browser.post(`${base}/sessions/${first.id}/next`, {});
  expect(made.status).toBe(201);
  const next = projectSessionSchema.parse(await made.json());
  expect(next.id).not.toBe(first.id);
  expect(next.title).toBe("Nouvelle session");
  expect(next.mode).toBe("auto");
  expect(next.responder).toEqual(first.responder);
  expect(next.agentMemberId).toBe(first.agentMemberId);
  expect(next.branch).not.toBeNull();
  expect(next.branch).not.toBe(first.branch);

  // Nobody would answer in the session of a deleted agent (D-240).
  db.update(agent).set({ retiredAt: new Date() }).run();
  const refused = await browser.post(`${base}/sessions/${first.id}/next`, {});
  expect(refused.status).toBe(404);
});

test("a session says whether its agent works or waits for a human's answer", async () => {
  const { setup, base } = await startWithAgent("edit", [{ text: "Ok." }]);
  started = setup;
  await setup.sh("git add -A && git commit -qm départ --allow-empty");
  const { browser, db } = setup.server;
  const agentMemberId =
    db
      .select({ id: member.id })
      .from(member)
      .where(isNotNull(member.agentId))
      .get()?.id ?? "";
  const session = projectSessionSchema.parse(
    await (
      await browser.post(`${base}/sessions`, {
        agentMemberId,
        title: "Activité",
      })
    ).json(),
  );
  const activity = async () =>
    z
      .object({ sessions: z.array(projectSessionSchema) })
      .parse(await (await browser.get(`${base}/sessions`)).json()).sessions[0]
      ?.activity;
  expect(await activity()).toBe("idle");

  db.insert(run)
    .values({
      id: "r1",
      threadId: session.threadId,
      agentMemberId,
      status: "running",
      providerId: "",
      model: "m",
      startedAt: new Date(),
    })
    .run();
  expect(await activity()).toBe("working");
  db.update(run).set({ status: "waiting" }).where(eq(run.id, "r1")).run();
  expect(await activity()).toBe("waiting");
  db.update(run).set({ status: "done" }).where(eq(run.id, "r1")).run();
  expect(await activity()).toBe("idle");
});

test("a session refused by the database leaves no branch nor folder behind", async () => {
  const { setup, base } = await startWithAgent("edit", [{ text: "Ok." }]);
  started = setup;
  await setup.sh("git add -A && git commit -qm départ --allow-empty");
  const { browser, db } = setup.server;
  const agentMemberId = db
    .select({ id: member.id })
    .from(member)
    .where(isNotNull(member.agentId))
    .get()?.id;
  db.run(
    sql.raw(
      "CREATE TRIGGER refuse_session BEFORE INSERT ON project_session BEGIN SELECT RAISE(ABORT, 'refused'); END",
    ),
  );
  const refused = await browser.post(`${base}/sessions`, {
    agentMemberId,
    title: "Refusée",
    ownBranch: true,
  });
  expect(refused.status).toBe(500);
  expect((await setup.sh("git branch --list 'session/*'")).stdout).toBe("");
  expect(
    (await setup.sh("git worktree list")).stdout.trim().split("\n"),
  ).toHaveLength(1);
});
