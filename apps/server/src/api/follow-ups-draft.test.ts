// The reply an agent drafts for a file's follow-up: written when clearly
// useful, offered otherwise, and never sent by itself (D-358).
import { followUpSchema, z } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { message } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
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

const draftText = "Bonjour,\nVoici ma réponse : [ta réponse].";

async function sceneWith(
  draft: "prepare" | "offer" | "none",
  text?: string,
): Promise<ReaderScene> {
  const created = await readerScene();
  created.setReply({
    ...invoice([], "2026-12-10", {
      title: "Répondre à la CAF",
      due: "2099-01-15",
      dueConfidence: 95,
      replyTo: "caf@example.test",
      replyConfidence: 95,
      draft,
    }),
    ...(text === undefined ? {} : { draftText: text }),
  });
  await created.upload(created.server.browser, "caf.txt", "Courrier CAF.");
  await idle();
  return created;
}

async function only({ server, ws }: ReaderScene) {
  const response = await server.browser.get(`/api/workspaces/${ws}/follow-ups`);
  const [found, ...others] = z
    .array(followUpSchema)
    .parse(await response.json());
  if (!found || others.length) throw new Error("expected one follow-up");
  return found;
}

const sentBy = ({ server, humanId }: ReaderScene) =>
  server.db
    .select()
    .from(message)
    .where(eq(message.authorMemberId, humanId))
    .all();

test("a clearly useful draft is ready with the follow-up, and nothing is sent", async () => {
  scene = await sceneWith("prepare", draftText);
  const before = sentBy(scene).length;
  expect(await only(scene)).toMatchObject({
    status: "proposed",
    draft: draftText,
    draftOffered: false,
    done: { mail: false },
  });
  expect(sentBy(scene)).toHaveLength(before);
  // The file's own words only reach the model marked as external.
  expect(scene.prompt()).toMatch(/<external-content-\w+>[^<]*Courrier CAF/u);
});

test("an offered draft is written once its person says yes, and only for them", async () => {
  scene = await sceneWith("offer", draftText);
  const offered = await only(scene);
  expect(offered).toMatchObject({ draft: null, draftOffered: true });
  const path = `/api/follow-ups/${offered.id}/draft`;
  expect((await send(scene.leaBrowser, path, "POST", {})).status).toBe(404);
  expect((await only(scene)).draft).toBeNull();
  const written = await send(scene.server.browser, path, "POST", {});
  expect(written.status).toBe(200);
  expect(await only(scene)).toMatchObject({
    draft: draftText,
    draftOffered: false,
  });
});

test("a draft the model fails to write leaves the file read and the offer open", async () => {
  scene = await sceneWith("prepare");
  const waiting = await only(scene);
  expect(waiting).toMatchObject({ draft: null, draftOffered: true });
  const path = `/api/follow-ups/${waiting.id}/draft`;
  expect((await send(scene.server.browser, path, "POST", {})).status).toBe(500);
  expect(await only(scene)).toMatchObject({ draftOffered: true });
});

test("sending by mail asks the agent for the text as the person corrected it", async () => {
  scene = await sceneWith("prepare", draftText);
  const { id } = await only(scene);
  const response = await send(
    scene.server.browser,
    `/api/follow-ups/${id}/decide`,
    "POST",
    {
      calendar: false,
      reminder: false,
      mail: true,
      draft: "Bonjour,\nJe viendrai mardi.",
    },
  );
  expect(response.status).toBe(200);
  const request = sentBy(scene).at(-1)?.bodyMd;
  expect(request).toContain("caf@example.test");
  expect(request).toContain("> Bonjour,\n> Je viendrai mardi.");
});
