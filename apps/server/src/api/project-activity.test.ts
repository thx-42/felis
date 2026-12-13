import {
  projectActivitySchema,
  projectSamplesSchema,
  projectThreadSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { member, projectSample, run } from "../db/schema.ts";
import { parseNumstat } from "../projects/project-activity.ts";
import { gitServer, initRepository } from "./project-git-testing.ts";

let started: Awaited<ReturnType<typeof gitServer>> | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
});

test("git's numstat is summed per day, binary files counting for nothing", () => {
  const out = [
    "@2026-12-10",
    "10\t2\tsrc/a.ts",
    "3\t0\tsrc/b.ts",
    "-\t-\tlogo.png",
    "",
    "@2026-12-09",
    "5\t5\tREADME.md",
  ].join("\n");
  expect([...parseNumstat(out)]).toEqual([
    ["2026-12-10", { added: 13, removed: 2 }],
    ["2026-12-09", { added: 5, removed: 5 }],
  ]);
});

test("a day brings together its messages, turns, tokens and the lines Git saw", async () => {
  const setup = await gitServer();
  started = setup;
  const { server, workspaceId, project } = setup;
  const base = `/api/workspaces/${workspaceId}/projects/${project.id}`;
  await setup.sh(initRepository);
  await setup.sh(
    "printf 'a\\nb\\nc\\n' > f.txt && git add -A && git commit -qm un",
  );
  const { threadId } = projectThreadSchema.parse(
    await (await server.browser.post(`${base}/thread`, {})).json(),
  );
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Bonjour",
    mentions: { members: [] },
  });
  const author = server.db.select({ id: member.id }).from(member).get();
  server.db
    .insert(run)
    .values({
      id: newId(),
      threadId,
      agentMemberId: author?.id ?? "",
      status: "done",
      providerId: "p",
      model: "m",
      usageJson: { inputTokens: 100, outputTokens: 20 },
      startedAt: new Date(),
      endedAt: new Date(Date.now() + 4000),
    })
    .run();
  const activity = projectActivitySchema.parse(
    await (await server.browser.get(`${base}/activity`)).json(),
  );
  expect(activity.linesKnown).toBe(true);
  expect(activity.days).toHaveLength(1);
  expect(activity.days[0]).toMatchObject({
    messages: 1,
    turns: 1,
    tokens: 120,
    workMs: 4000,
    linesAdded: 3,
    linesRemoved: 0,
    topMemberId: author?.id,
  });
  expect(activity.workers[0]).toMatchObject({ turns: 1, messages: 1 });
});

test("readings come back for the range asked, oldest first", async () => {
  const setup = await gitServer();
  started = setup;
  const { server, workspaceId, project } = setup;
  const now = Date.now();
  for (const [minutesAgo, cpu] of [
    [200, 90],
    [30, 10],
    [10, 30],
  ] as const) {
    server.db
      .insert(projectSample)
      .values({
        projectId: project.id,
        at: new Date(now - minutesAgo * 60_000),
        cpuPercent: cpu,
        memoryBytes: 1000,
        diskUsedBytes: 5000,
      })
      .run();
  }
  const read = async (range: string) =>
    projectSamplesSchema
      .parse(
        await (
          await server.browser.get(
            `/api/workspaces/${workspaceId}/projects/${project.id}/samples?range=${range}`,
          )
        ).json(),
      )
      .samples.map((sample) => sample.cpuPercent);
  expect(await read("1h")).toEqual([10, 30]);
  expect(await read("24h")).toEqual([90, 10, 30]);
});
