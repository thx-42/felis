import { projectSessionSchema } from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member, run } from "../db/schema.ts";
import { startWithAgent } from "./project-agent-testing.ts";

let started: Awaited<ReturnType<typeof startWithAgent>>["setup"] | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
});

test("closing, merging or restoring a session is refused while its run is busy", async () => {
  const { setup, base } = await startWithAgent("edit", [{ text: "Fini." }]);
  started = setup;
  await setup.sh("git add -A && git commit -qm départ --allow-empty");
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
        title: "Occupée",
        ownBranch: false,
        mode: "auto",
      })
    ).json(),
  );
  for (const status of ["running", "waiting"] as const) {
    const runId = `run-${status}`;
    setup.server.db
      .insert(run)
      .values({
        id: runId,
        threadId: session.threadId,
        agentMemberId,
        status,
        providerId: "deepseek",
        model: "deepseek-chat",
        startedAt: new Date(),
      })
      .run();
    const requests = [
      () =>
        setup.server.browser.post(`${base}/sessions/${session.id}/close`, {
          dropBranch: false,
        }),
      () =>
        setup.server.browser.post(`${base}/sessions/${session.id}/merge`, {
          dropBranch: true,
        }),
      () =>
        setup.server.browser.get(
          `${base}/sessions/${session.id}/checkpoints/1/restore`,
          { method: "POST" },
        ),
    ];
    for (const request of requests) {
      const response = await request();
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "SESSION_WORKING" });
    }
    setup.server.db.delete(run).where(eq(run.id, runId)).run();
  }
});
