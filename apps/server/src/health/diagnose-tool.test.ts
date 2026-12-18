import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import {
  agent,
  channel,
  gatewayConnection,
  run,
  thread,
} from "../db/schema.ts";
import { cleanupScenes, createScene, type Scene } from "../gateway/testing.ts";
import { addRun } from "../gateway/testing-db.ts";
import { translate } from "../i18n/i18n.ts";
import { diagnoseTool } from "./diagnose-tool.ts";

afterEach(cleanupScenes);

/** Moka as the personal agent of `ownerUserId`, asked by them. */
function personalRun(scene: Scene, ownerUserId: string) {
  scene.db
    .update(agent)
    .set({ ownerUserId })
    .where(eq(agent.id, scene.ids.mokaAgentId))
    .run();
  const channelId = newId();
  const threadId = newId();
  scene.db
    .insert(channel)
    .values({
      id: channelId,
      workspaceId: scene.ids.ws,
      kind: "room",
      name: "x",
    })
    .run();
  scene.db
    .insert(thread)
    .values({
      id: threadId,
      channelId,
      title: "x",
      createdByMemberId: scene.ids.ownerMemberId,
      createdAt: new Date(),
    })
    .run();
  const runId = newId();
  addRun(scene, { id: runId, threadId });
  scene.db
    .update(run)
    .set({ requesterUserId: ownerUserId })
    .where(eq(run.id, runId))
    .run();
  return {
    db: scene.db,
    workspaceId: scene.ids.ws,
    agentMemberId: scene.ids.mokaMemberId,
    runId,
    threadId,
  };
}

function brokenConnection(scene: Scene) {
  const now = new Date();
  scene.db
    .insert(gatewayConnection)
    .values({
      id: newId(),
      workspaceId: scene.ids.ws,
      network: "whatsapp",
      name: "WhatsApp · Maison",
      agentMemberId: scene.ids.mokaMemberId,
      status: "error",
      lastError: "session closed token=abc",
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

test("the owner's personal agent reads the broken connection, without its raw error", async () => {
  const scene = await createScene();
  brokenConnection(scene);
  const result = await diagnoseTool(personalRun(scene, scene.ids.ownerUserId));
  expect(result.failed).toBe(false);
  expect(result.text).toContain("WhatsApp · Maison");
  expect(result.text).toContain(
    translate("fr", "runs:model.health.codes.GATEWAY_ERROR"),
  );
  expect(result.text).not.toContain("token=abc");
});

test("a personal agent whose owner cannot repair felis reads nothing", async () => {
  const scene = await createScene();
  brokenConnection(scene);
  const result = await diagnoseTool(personalRun(scene, scene.ids.leaUserId));
  expect(result.failed).toBe(true);
  expect(result.text).not.toContain("WhatsApp");
});
