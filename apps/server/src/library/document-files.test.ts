import { mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { createDocumentFile } from "./document-files.ts";
import { libraryRoot } from "./note-file.ts";

const made: string[] = [];
afterEach(async () => {
  for (const dir of made.splice(0)) await rm(dir, { recursive: true });
});

test("a documents folder linked out of the library receives no file", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "felis-docs-"));
  const outside = await mkdtemp(join(tmpdir(), "felis-out-"));
  made.push(dataDir, outside);
  const ws = "8c7d1e0e-3a51-4b44-9a43-6a1d2f0c9b11";
  const root = libraryRoot(dataDir, ws);
  await mkdir(root, { recursive: true });
  await symlink(outside, join(root, "documents"));
  await expect(
    createDocumentFile(dataDir, ws, {
      name: "bail.pdf",
      bytes: new Uint8Array([1, 2, 3]),
      header: (name) => ({ file: name }),
    }),
  ).rejects.toThrow();
  expect(await readdir(outside)).toEqual([]);
});

test("a scanner may give the same name to any number of files", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "felis-docs-"));
  made.push(dataDir);
  const ws = "8c7d1e0e-3a51-4b44-9a43-6a1d2f0c9b11";
  const paths = new Set<string>();
  for (let index = 0; index < 60; index += 1) {
    const file = await createDocumentFile(dataDir, ws, {
      name: `${"scan".repeat(30)}.pdf`,
      bytes: new Uint8Array([index]),
      header: (name) => ({ file: name }),
    });
    paths.add(file.path);
  }
  expect(paths.size).toBe(60);
});
