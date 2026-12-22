import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { uploadPath } from "../chat/uploads.ts";
import { newId } from "../db/id.ts";
import { sentDocumentText } from "./sent-document.ts";

let dir: string;
afterEach(() => rm(dir, { recursive: true, force: true }));

test("a damaged file is parsed once, not at every turn of the conversation", async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-sent-"));
  const row = {
    id: newId(),
    workspaceId: newId(),
    threadId: newId(),
    memberId: newId(),
    name: "broken.pdf",
    mediaType: "application/pdf",
    size: 15,
    createdAt: new Date(),
  };
  const path = uploadPath(dir, row);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "%PDF-1.7 broken");
  expect(await sentDocumentText(dir, row)).toBeNull();
  // Without its bytes, only what was remembered can answer.
  await rm(path);
  expect(await sentDocumentText(dir, row)).toBeNull();
});
