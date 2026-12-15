// Saves from the editor against a file that changes or is too large.
import { expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { readProjectFile, saveProjectFile } from "./project-files.ts";

/** A project folder of one file, as felis-node reads and writes it. */
function folder(content: string, limit = Number.POSITIVE_INFINITY) {
  const files = new Map([["notes.txt", content]]);
  const link = {
    async request(request: { type: string; path?: string; content?: string }) {
      // A real round trip: other saves may run meanwhile.
      await new Promise((resolve) => setTimeout(resolve, 5));
      const path = request.path ?? "";
      if (request.type === "project.file.read") {
        const text = files.get(path) ?? "";
        return {
          content: text.slice(0, limit),
          truncated: text.length > limit,
        };
      }
      files.set(path, request.content ?? "");
      return { bytes: (request.content ?? "").length };
    },
  } as unknown as Pick<SpawnerLink, "request">;
  return { files, link };
}

test("two saves from the same version keep both changes", async () => {
  const { files, link } = folder("alpha\nbeta\nother\n");
  const read = await readProjectFile(link, "p1", "notes.txt");
  const [first, second] = await Promise.all([
    saveProjectFile(link, "p1", "notes.txt", {
      content: "new\nbeta\nother\n",
      baseVersion: read.version,
    }),
    saveProjectFile(link, "p1", "notes.txt", {
      content: "alpha\nbeta\nchanged\n",
      baseVersion: read.version,
    }),
  ]);
  expect(first.outcome).toBe("saved");
  expect(second.outcome).toBe("merged");
  expect(files.get("notes.txt")).toBe("new\nbeta\nchanged\n");
});

test("a merge base read in another workspace is not reused", async () => {
  const { files, link } = folder("alpha\nbeta\n");
  const read = await readProjectFile(link, "p1", "notes.txt", "w1");
  files.set("notes.txt", "alpha\nbeta\nomega\n");
  const saved = await saveProjectFile(
    link,
    "p1",
    "notes.txt",
    { content: "ALPHA\nbeta\n", baseVersion: read.version },
    "w2",
  );
  expect(saved.outcome).toBe("conflict");
});

test("the merge base cache is bounded by bytes", async () => {
  const { files, link } = folder("alpha\nbeta\n");
  const read = await readProjectFile(link, "p1", "notes.txt", "w1");
  // More than the 32 MiB budget pushes the target file out of the cache.
  for (let index = 0; index < 35; index += 1) {
    files.set(
      `big-${index}.txt`,
      `${String(index).padStart(8, "0")}${"x".repeat(1_000_000)}`,
    );
    await readProjectFile(link, "p1", `big-${index}.txt`, "w1");
  }
  files.set("notes.txt", "alpha\nbeta\nomega\n");
  const saved = await saveProjectFile(
    link,
    "p1",
    "notes.txt",
    { content: "ALPHA\nbeta\n", baseVersion: read.version },
    "w1",
  );
  expect(saved.outcome).toBe("conflict");
});

test("a file read only in part is never written back", async () => {
  const whole = `${"x".repeat(20)}tail`;
  const { files, link } = folder(whole, 20);
  const read = await readProjectFile(link, "p1", "notes.txt");
  expect(read.truncated).toBe(true);
  await expect(
    saveProjectFile(link, "p1", "notes.txt", {
      content: "short",
      baseVersion: read.version,
    }),
  ).rejects.toMatchObject({ code: "PROJECT_FILE_TOO_LARGE" });
  expect(files.get("notes.txt")).toBe(whole);
});
