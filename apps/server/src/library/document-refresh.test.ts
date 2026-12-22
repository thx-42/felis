// The SQLite index of files follows what is on disk (D-355).
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import {
  invoice,
  party,
  type ReaderScene,
  readerScene,
} from "../api/testing-people-docs.ts";
import { idle } from "../documents/reading-queue.ts";
import { documentsOfCard } from "./document-people.ts";
import { listDocuments, searchDocuments } from "./document-store.ts";

let scene: ReaderScene | undefined;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
  scene = undefined;
});

async function oneInvoice() {
  scene = await readerScene();
  const { server, ws, setReply, upload } = scene;
  setReply(invoice([party("Acme Corp", "company")]));
  await upload(server.browser, "acme.txt", "Facture Acme Corp.");
  await idle();
  const deps = { db: server.db, dataDir: server.dataDir };
  const [listed] = await listDocuments(deps, ws);
  const cardId = listed?.people[0]?.cardId ?? "";
  expect(listed?.people[0]?.name).toBe("Acme Corp");
  const note = join(
    server.dataDir,
    "workspaces",
    ws,
    "library",
    "documents",
    "acme.txt.md",
  );
  return { deps, ws, cardId, note };
}

test("an index made by an older version finds its people again", async () => {
  const { deps, ws, cardId } = await oneInvoice();
  deps.db.run(sql`DELETE FROM document_person`);
  deps.db.run(
    sql`UPDATE document_meta SET indexed_at = NULL, classified_by = NULL, fts_rowid = NULL`,
  );
  expect(await documentsOfCard(deps, ws, cardId)).toHaveLength(1);
  const [listed] = await listDocuments(deps, ws);
  expect(listed?.people.map((one) => one.name)).toEqual(["Acme Corp"]);
  expect(listed?.classifiedBy).toBe("Moka");
  expect(searchDocuments(deps.db, ws, "acme")).toHaveLength(1);
});

test("a companion note edited or removed by hand is followed", async () => {
  const { deps, ws, cardId, note } = await oneInvoice();
  const text = await readFile(note, "utf8");
  // The index keeps whole milliseconds: the edit must fall in a later one.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await writeFile(note, text.replace("type: Facture", "type: Contrat"));
  expect((await listDocuments(deps, ws))[0]?.type).toBe("Contrat");
  await rm(note);
  expect(await listDocuments(deps, ws)).toEqual([]);
  expect(searchDocuments(deps.db, ws, "acme")).toEqual([]);
  expect(await documentsOfCard(deps, ws, cardId)).toEqual([]);
});
