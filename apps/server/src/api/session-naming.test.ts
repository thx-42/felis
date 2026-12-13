import { projectSessionSchema } from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { nameSession } from "../chat/auto-title.ts";
import { member, thread } from "../db/schema.ts";
import { sequenceModel } from "../runs/testing.ts";
import { type AgentSetup, startWithAgent } from "./project-agent-testing.ts";

let started: AgentSetup | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
});

test("a code session is named after its first exchange, as a conversation is (D-219)", async () => {
  const { setup, base } = await startWithAgent("edit", [{ text: "Fait." }]);
  started = setup;
  const { server } = setup;
  const agentMemberId = server.db
    .select({ id: member.id })
    .from(member)
    .where(isNotNull(member.agentId))
    .get()?.id;
  const created = projectSessionSchema.parse(
    await (
      await server.browser.post(`${base}/sessions`, {
        agentMemberId,
        title: "Ajoute les créneaux.",
        ownBranch: false,
      })
    ).json(),
  );
  await server.browser.post(`/api/threads/${created.threadId}/messages`, {
    bodyMd: "Ajoute les créneaux.",
  });
  await server.runs.idle();
  const namer = sequenceModel([], { sessionTitle: "Créneaux de réservation" });
  await nameSession(
    {
      db: server.db,
      vault: server.vault,
      modelFactory: () => namer.model,
      dataDir: server.dataDir,
    },
    created.threadId,
  );
  const named = server.db
    .select({ title: thread.title })
    .from(thread)
    .where(eq(thread.id, created.threadId))
    .get();
  expect(named?.title).toBe("Créneaux de réservation");
});
