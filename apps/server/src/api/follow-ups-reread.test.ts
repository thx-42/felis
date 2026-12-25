// Re-readings of a follow-up's document: grounding, open proposal updates,
// retirement when the deadline vanishes, and decisions that stay final.
import { followUpSchema, z } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { boardCard, followUp as followUpTable } from "../db/schema.ts";
import { enqueueReading, idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  invoice,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

type Reply = NonNullable<Parameters<typeof invoice>[2]>;
const listSchema = z.array(followUpSchema);
const path = "documents/courrier-caf.txt";

function followUp(overrides: Partial<Reply> = {}): Reply {
  return {
    title: "Répondre à la CAF",
    due: "2099-01-15",
    dueConfidence: 95,
    replyTo: "caf@example.test",
    replyConfidence: 95,
    question: null,
    ...overrides,
  };
}

const asking = (overrides: Partial<Reply> = {}) =>
  followUp({ question: "Tu veux que je réponde par mail ?", ...overrides });

async function sceneWith(reply: Reply): Promise<ReaderScene> {
  const created = await readerScene();
  created.setReply(invoice([], "2026-12-10", reply));
  const response = await created.upload(
    created.server.browser,
    "courrier-caf.txt",
    "Courrier de la CAF.",
  );
  expect(response.status).toBe(201);
  await idle();
  return created;
}

async function reread(
  created: ReaderScene,
  reply: Reply | null,
): Promise<void> {
  created.setReply(invoice([], "2026-12-11", reply));
  enqueueReading(
    { db: created.server.db, dataDir: created.server.dataDir },
    created.ws,
    path,
  );
  await idle();
}

async function list(created: ReaderScene) {
  const response = await created.server.browser.get(
    `/api/workspaces/${created.ws}/follow-ups`,
  );
  return listSchema.parse(await response.json());
}

function followUpRows(created: ReaderScene) {
  return created.server.db.select().from(followUpTable).all();
}

test("a reading with neither question nor valid upcoming date is rejected", async () => {
  scene = await sceneWith(
    followUp({ due: null, question: null, replyTo: null, replyConfidence: 0 }),
  );
  expect(await list(scene)).toEqual([]);
  expect(followUpRows(scene)).toEqual([]);
  expect(scene.server.db.select().from(boardCard).all()).toEqual([]);
  await reread(
    scene,
    followUp({
      due: "2020-01-15",
      question: null,
      replyTo: null,
      replyConfidence: 0,
    }),
  );
  expect(await list(scene)).toEqual([]);
  expect(followUpRows(scene)).toEqual([]);
});

test("re-reading with a changed deadline updates the open proposal", async () => {
  scene = await sceneWith(asking());
  const before = await list(scene);
  expect(before).toHaveLength(1);
  expect(before[0]).toMatchObject({
    title: "Répondre à la CAF",
    dueDate: "2099-01-15",
  });
  await reread(
    scene,
    asking({
      title: "Répondre à la CAF avant l'échéance",
      due: "2099-03-01",
      dueConfidence: 70,
    }),
  );
  const after = await list(scene);
  expect(after).toHaveLength(1);
  expect(after[0]).toMatchObject({
    id: before[0]?.id,
    title: "Répondre à la CAF avant l'échéance",
    dueDate: "2099-03-01",
    dueConfidence: 70,
  });
});

test("re-reading without a deadline retires the open proposal", async () => {
  scene = await sceneWith(asking());
  expect(await list(scene)).toHaveLength(1);
  await reread(scene, asking({ due: null, dueConfidence: 0 }));
  expect(await list(scene)).toEqual([]);
  expect(followUpRows(scene)).toEqual([]);
});

test("re-reading a file that calls for nothing any more retires its proposal", async () => {
  scene = await sceneWith(asking());
  expect(await list(scene)).toHaveLength(1);
  await reread(scene, null);
  expect(followUpRows(scene)).toEqual([]);
});

test("re-reading after an accepted decision keeps it and creates no new task", async () => {
  scene = await sceneWith(asking());
  const decided = (await list(scene))[0];
  if (!decided) throw new Error("missing follow-up");
  const response = await send(
    scene.server.browser,
    `/api/follow-ups/${decided.id}/decide`,
    "POST",
    { calendar: true, reminder: false, mail: false },
  );
  expect(response.status).toBe(200);
  await reread(scene, followUp({ title: "Autre tâche", due: "2099-04-01" }));
  const rows = followUpRows(scene);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: decided.id,
    status: "done",
    title: "Répondre à la CAF",
    dueDate: "2099-01-15",
  });
  expect(await list(scene)).toEqual([]);
  expect(scene.server.db.select().from(boardCard).all()).toEqual([]);
});

test("re-reading after a dismissal keeps it and proposes nothing again", async () => {
  scene = await sceneWith(asking());
  const dismissed = (await list(scene))[0];
  if (!dismissed) throw new Error("missing follow-up");
  const response = await send(
    scene.server.browser,
    `/api/follow-ups/${dismissed.id}/decide`,
    "POST",
    { calendar: false, reminder: false, mail: false },
  );
  expect(response.status).toBe(200);
  await reread(scene, followUp({ title: "Autre tâche", due: "2099-04-01" }));
  const rows = followUpRows(scene);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: dismissed.id,
    status: "dismissed",
    title: "Répondre à la CAF",
  });
  expect(await list(scene)).toEqual([]);
  expect(scene.server.db.select().from(boardCard).all()).toEqual([]);
});
