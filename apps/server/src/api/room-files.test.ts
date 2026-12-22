import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type DossierEvent, dossierReportSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { uploadPath } from "../chat/uploads.ts";
import { newId } from "../db/id.ts";
import { intakeSource } from "../db/intake.ts";
import { channel, message, thread, upload } from "../db/schema.ts";
import { intakeTick } from "../documents/intake-watch.ts";
import { idle } from "../documents/reading-queue.ts";
import { collectRoomFiles } from "../documents/room-files.ts";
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

async function roomSetup() {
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
  return { server, ws, humanId, db, roomId, threadId };
}

test("an unreadable room file does not block the others and is retried after correction", async () => {
  const { server, ws, humanId, db, threadId } = await roomSetup();
  const bad = {
    id: newId(),
    workspaceId: ws,
    threadId,
    memberId: humanId,
    name: "broken.pdf",
    mediaType: "application/pdf",
    size: 14,
    createdAt: new Date(),
  };
  const good = {
    id: newId(),
    workspaceId: ws,
    threadId,
    memberId: humanId,
    name: "facture.txt",
    mediaType: "text/plain",
    size: bill.evidence.length,
    createdAt: new Date(),
  };
  db.insert(upload).values([bad, good]).run();
  const badPath = uploadPath(server.dataDir, bad);
  const goodPath = uploadPath(server.dataDir, good);
  await mkdir(dirname(badPath), { recursive: true });
  await writeFile(badPath, "%PDF-1.7 broken");
  await writeFile(goodPath, bill.evidence);
  const when = new Date(Date.now() + 60_000);
  for (const file of [bad, good]) {
    db.insert(message)
      .values({
        id: newId(),
        threadId,
        authorMemberId: humanId,
        bodyMd: "",
        mentions: { members: [], files: [file.id], artifacts: [], cards: [] },
        createdAt: when,
      })
      .run();
  }
  const labels = () =>
    db
      .select()
      .from(intakeSource)
      .where(eq(intakeSource.workspaceId, ws))
      .all()
      .map((source) => source.label)
      .sort();
  let warned = 0;
  const logger = {
    warn: () => {
      warned += 1;
    },
  };
  await collectRoomFiles(server, ws, logger);
  await collectRoomFiles(server, ws, logger);
  expect(labels()).toEqual(["facture.txt"]);
  // Read and reported once, not at every turn.
  expect(warned).toBe(1);

  const pdf = await readFile(
    join(import.meta.dirname, "../documents/testing/two-pages.pdf"),
  );
  await writeFile(badPath, pdf);
  await collectRoomFiles(server, ws);
  expect(labels()).toEqual(["broken.pdf", "facture.txt"]);
});

test("a room file older than thirty already-known messages is still collected", async () => {
  const { server, ws, humanId, db, roomId, threadId } = await roomSetup();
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
  const base = Date.now() + 60_000;
  const ids = Array.from({ length: 31 }, () => newId());
  for (const [index, id] of ids.entries()) {
    db.insert(message)
      .values({
        id,
        threadId,
        authorMemberId: humanId,
        bodyMd: "",
        mentions: { members: [], files: [file.id], artifacts: [], cards: [] },
        createdAt: new Date(base + index * 1000),
      })
      .run();
  }
  for (const id of ids.slice(1)) {
    db.insert(intakeSource)
      .values({
        workspaceId: ws,
        origin: `room:${roomId}`,
        externalId: `${id}#${file.id}`,
        path: `sources/known-${id}/facture.txt`,
        fingerprint: id,
        label: "facture.txt",
        createdAt: new Date(),
      })
      .run();
  }
  await collectRoomFiles(server, ws);
  const found = db
    .select()
    .from(intakeSource)
    .where(eq(intakeSource.externalId, `${ids[0]}#${file.id}`))
    .get();
  expect(found?.origin).toBe(`room:${roomId}`);
});
