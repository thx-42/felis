import {
  projectSessionChangesSchema,
  projectSessionSchema,
} from "@felis/shared";
import { isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import {
  type AgentSetup,
  call,
  startWithAgent,
} from "./project-agent-testing.ts";

let started: AgentSetup | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
});

test("lists a project's conversation changes in one grouped answer", async () => {
  const { setup, base } = await startWithAgent("edit", [
    call("project_write_file", {
      path: "slots.txt",
      content: "9 h\n10 h\n",
    }),
    { text: "Fait." },
  ]);
  started = setup;
  await setup.sh("git add -A && git commit -qm start --allow-empty");
  const agentMemberId =
    setup.server.db
      .select({ id: member.id })
      .from(member)
      .where(isNotNull(member.agentId))
      .get()?.id ?? "";
  const session = projectSessionSchema.parse(
    await (
      await setup.server.browser.post(`${base}/sessions`, {
        agentMemberId,
        title: "Créneaux",
        mode: "auto",
      })
    ).json(),
  );
  await setup.server.browser.post(`/api/threads/${session.threadId}/messages`, {
    bodyMd: "Écris les créneaux.",
  });
  await setup.server.runs.idle();
  await setup.sh(
    `git update-ref refs/pull/41/head refs/heads/${session.branch}`,
  );

  const response = await setup.server.browser.get(`${base}/sessions/changes`);

  expect(response.status).toBe(200);
  const { changes } = projectSessionChangesSchema.parse(await response.json());
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({
    sessionId: session.id,
    added: 2,
    removed: 0,
    files: 1,
    measured: true,
    pullRequest: 41,
  });
  expect(changes[0]?.durationMs).toBeGreaterThanOrEqual(0);

  const closed = await setup.server.browser.post(
    `${base}/sessions/${session.id}/close`,
    { dropBranch: true },
  );
  expect(closed.status).toBe(204);
  const after = projectSessionChangesSchema.parse(
    await (await setup.server.browser.get(`${base}/sessions/changes`)).json(),
  );
  expect(after.changes[0]).toMatchObject({
    sessionId: session.id,
    added: 2,
    removed: 0,
    files: 1,
    measured: true,
  });
});

test("refuses a member of another workspace", async () => {
  const { setup, base } = await startWithAgent("edit", []);
  started = setup;
  await setup.sh("git add -A && git commit -qm start --allow-empty");
  const other = await setup.server.signInSecondAccount();
  const response = await other.get(`${base}/sessions/changes`);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "NOT_FOUND" });
});
