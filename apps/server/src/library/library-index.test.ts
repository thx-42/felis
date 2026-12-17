import { randomUUID } from "node:crypto";
import { mkdir, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { searchNotes } from "./library-index.ts";
import { deleteNote, writeNote } from "./library-store.ts";

let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let dataDir: string;
let workspaceId: string;

beforeEach(async () => {
  testDb = await createTestDatabase();
  dataDir = dirname(testDb.filePath);
  workspaceId = randomUUID();
});

afterEach(async () => {
  await testDb.cleanup();
});

function noteFile(path: string): string {
  return join(dataDir, "workspaces", workspaceId, "library", `${path}.md`);
}

test("finds a note without diacritics and returns a snippet", async () => {
  await writeNote(dataDir, workspaceId, {
    path: "Voyages/Thaïlande",
    body: "Les plages de Thaïlande sont belles.",
    by: "teo",
  });

  const hits = await searchNotes(testDb.db, dataDir, workspaceId, "thailande");
  expect(hits).toHaveLength(1);
  expect(hits[0]).toMatchObject({
    path: "Voyages/Thaïlande",
    title: "Thaïlande",
  });
  expect(hits[0]?.snippet).toContain("Thaïlande");
  expect(await searchNotes(testDb.db, dataDir, workspaceId, "  ")).toEqual([]);
});

test("reindexes a note edited directly on disk", async () => {
  await writeNote(dataDir, workspaceId, {
    path: "Voyage",
    body: "premier texte",
    by: "teo",
  });
  expect(
    (await searchNotes(testDb.db, dataDir, workspaceId, "premier")).map(
      (hit) => hit.path,
    ),
  ).toEqual(["Voyage"]);

  const file = noteFile("Voyage");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(
    file,
    "---\nmodified_by: externe\n---\nsecond texte unique",
    "utf8",
  );
  const later = new Date(Date.now() + 5000);
  await utimes(file, later, later);

  expect(
    (await searchNotes(testDb.db, dataDir, workspaceId, "second")).map(
      (hit) => hit.path,
    ),
  ).toEqual(["Voyage"]);
  expect(await searchNotes(testDb.db, dataDir, workspaceId, "premier")).toEqual(
    [],
  );
});

test("drops a note deleted from disk", async () => {
  await writeNote(dataDir, workspaceId, {
    path: "Éphémère",
    body: "mot unique zébulon",
    by: "teo",
  });
  expect(
    await searchNotes(testDb.db, dataDir, workspaceId, "zebulon"),
  ).toHaveLength(1);

  await deleteNote(dataDir, workspaceId, "Éphémère");
  expect(await searchNotes(testDb.db, dataDir, workspaceId, "zebulon")).toEqual(
    [],
  );
});

test("a search racing with a trash settles without losing the index", async () => {
  await writeNote(dataDir, workspaceId, {
    path: "Éphémère",
    body: "mot unique zébulon",
    by: "teo",
  });
  const results = await Promise.allSettled([
    searchNotes(testDb.db, dataDir, workspaceId, "zebulon"),
    deleteNote(dataDir, workspaceId, "Éphémère"),
  ]);
  expect(results.every((result) => result.status === "fulfilled")).toBe(true);
  expect(await searchNotes(testDb.db, dataDir, workspaceId, "zebulon")).toEqual(
    [],
  );
});

test("deleting a workspace clears its library index rows", async () => {
  testDb.db
    .insert(workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: new Date(),
    })
    .run();
  await writeNote(dataDir, workspaceId, {
    path: "Privée",
    body: "secret zébulon",
    by: "teo",
  });
  expect(
    await searchNotes(testDb.db, dataDir, workspaceId, "zebulon"),
  ).toHaveLength(1);
  const countOf = (table: "library_file" | "library_fts") =>
    testDb.db.get<{ count: number }>(
      sql`SELECT count(*) AS count FROM ${sql.identifier(table)} WHERE workspace_id = ${workspaceId}`,
    )?.count;
  expect([countOf("library_file"), countOf("library_fts")]).toEqual([1, 1]);
  testDb.db.delete(workspace).where(eq(workspace.id, workspaceId)).run();
  expect([countOf("library_file"), countOf("library_fts")]).toEqual([0, 0]);
});

test("keeps workspaces apart", async () => {
  const otherWorkspace = randomUUID();
  await writeNote(dataDir, workspaceId, {
    path: "Privée",
    body: "secret partagé",
    by: "teo",
  });
  expect(
    await searchNotes(testDb.db, dataDir, otherWorkspace, "secret"),
  ).toEqual([]);
  expect(
    await searchNotes(testDb.db, dataDir, workspaceId, "secret"),
  ).toHaveLength(1);
});

test("falls back to OR search when multi-word synonym queries have no AND match", async () => {
  await writeNote(dataDir, workspaceId, {
    path: "Maison",
    body: "J'habite à Coulommiers en Seine-et-Marne.",
    by: "teo",
  });
  const hits = await searchNotes(
    testDb.db,
    dataDir,
    workspaceId,
    "ville localisation Coulommiers",
  );
  expect(hits).toHaveLength(1);
  expect(hits[0]?.path).toBe("Maison");
});
