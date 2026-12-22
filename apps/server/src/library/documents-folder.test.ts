import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  appendNote,
  deleteNote,
  listNotes,
  writeNote,
} from "./library-store.ts";
import { renameNote } from "./note-rename.ts";
import { trashNote } from "./trash.ts";

let dataDir: string;
let workspaceId: string;
let root: string;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "felis-library-"));
  workspaceId = randomUUID();
  root = join(dataDir, "workspaces", workspaceId, "library");
  await mkdir(join(root, "documents"), { recursive: true });
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

test("the documents folder is refused under every name the disk gives it", async () => {
  for (const folder of ["documents", "Documents", "document\u017f"]) {
    const path = `${folder}/contrat.pdf`;
    const refused = { code: "NOTE_INVALID" };
    await expect(
      writeNote(dataDir, workspaceId, { path, body: "x", by: "teo" }),
    ).rejects.toMatchObject(refused);
    await expect(
      appendNote(dataDir, workspaceId, { path, content: "x", by: "teo" }),
    ).rejects.toMatchObject(refused);
    await expect(deleteNote(dataDir, workspaceId, path)).rejects.toMatchObject(
      refused,
    );
    await expect(trashNote(dataDir, workspaceId, path)).rejects.toMatchObject(
      refused,
    );
    await expect(
      renameNote(dataDir, workspaceId, "Autre", path),
    ).rejects.toMatchObject(refused);
  }
});

test("notes in a Documents folder of one's own stay where the disk tells them apart", async () => {
  await mkdir(join(root, "Documents"), { recursive: true });
  await writeFile(join(root, "Documents", "Bail.md"), "Mon bail.");
  const distinct = !(await readdir(join(root, "documents"))).includes(
    "Bail.md",
  );
  const paths = (await listNotes(dataDir, workspaceId)).map(
    (note) => note.path,
  );
  expect(paths).toEqual(distinct ? ["Documents/Bail"] : []);
});

test("a note at the root may be called Documents", async () => {
  await writeNote(dataDir, workspaceId, {
    path: "Documents",
    body: "Où ranger quoi.",
    by: "teo",
  });
  const paths = (await listNotes(dataDir, workspaceId)).map(
    (note) => note.path,
  );
  expect(paths).toEqual(["Documents"]);
});
