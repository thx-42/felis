import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { type DossierEvent, dossierReportSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { uploadPath } from "../chat/uploads.ts";
import { newId } from "../db/id.ts";
import { channel, message, thread, upload } from "../db/schema.ts";
import { intakeTick } from "../documents/intake-watch.ts";
import { idle } from "../documents/reading-queue.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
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

const bill: DossierEvent = {
  issuer: "Maison Indigo",
  reference: "DEV-987",
  kind: "invoice",
  date: "2021-05-01",
  amountMinor: 500000,
  currency: "EUR",
  confidence: 95,
  evidence: "Maison Indigo DEV-987 facture 2021-05-01 TTC 5000,00 EUR",
};

test("a file sent in the chosen room is read, and leaves with its message", async () => {
  scene = await readerScene();
  const { server, ws, humanId } = scene;
  const { db } = server;
  const roomId = newId();
  const threadId = newId();
  db.insert(channel)
    .values({ id: roomId, workspaceId: ws, kind: "room", name: "Achats" })
    .run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId: roomId,
      title: "Fournisseur",
      createdByMemberId: humanId,
      createdAt: new Date(),
    })
    .run();
  updateIntake(server, ws, { ...intakeView(server, ws).config, roomId });
  const file = {
    id: newId(),
    workspaceId: ws,
    threadId,
    memberId: humanId,
    name: "facture.txt",
    mediaType: "text/plain",
    size: bill.evidence.length,
    createdAt: new Date(),
  };
  db.insert(upload).values(file).run();
  const path = uploadPath(server.dataDir, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bill.evidence);
  const id = newId();
  db.insert(message)
    .values({
      id,
      threadId,
      authorMemberId: humanId,
      bodyMd: "",
      mentions: { members: [], files: [file.id], artifacts: [], cards: [] },
      createdAt: new Date(),
    })
    .run();
  scene.setReply({ ...invoice([]), ...{ events: [bill] } });
  await intakeTick(server, ws);
  const report = async () =>
    dossierReportSchema.parse(
      await (await server.browser.get(`${scene.base}/dossiers`)).json(),
    );
  expect((await report()).dossiers).toHaveLength(1);
  await intakeTick(server, ws);
  expect(intakeView(server, ws).imported).toBe(1);
  db.update(message).set({ hidden: true }).where(eq(message.id, id)).run();
  expect((await report()).dossiers).toHaveLength(0);
});
