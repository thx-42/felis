import { expect, test } from "vitest";
import { invoice, readerScene } from "../api/testing-people-docs.ts";
import { addDocument } from "../library/document-store.ts";
import { configureReading, enqueueReading, idle } from "./reading-queue.ts";

test("a file asked for again while it is read is read again, once", async () => {
  const { server, ws, humanId } = await readerScene();
  const deps = { db: server.db, dataDir: server.dataDir };
  let calls = 0;
  configureReading(server.db, async ({ target, path }) => {
    calls += 1;
    if (calls === 1) {
      enqueueReading(deps, target, path);
      enqueueReading(deps, target, path);
    }
    return { reading: invoice([]), readerMemberId: humanId };
  });
  await addDocument(deps, ws, {
    name: "a.txt",
    mediaType: "text/plain",
    bytes: new TextEncoder().encode("Facture."),
    source: "upload",
    addedBy: humanId,
  });
  await idle();
  expect(calls).toBe(2);
  await server.cleanup();
});
