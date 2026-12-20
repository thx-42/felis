import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { extractText, readableMediaType } from "./extract.ts";
import { closeOcr } from "./ocr.ts";

const fixtures = join(import.meta.dirname, "testing");
let tempDir: string | null = null;

afterAll(async () => {
  await closeOcr();
  if (tempDir !== null) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("extracts text from a two-page PDF", async () => {
  const bytes = await readFile(join(fixtures, "two-pages.pdf"));
  const result = await extractText({
    bytes,
    mediaType: "application/pdf",
    name: "contract.pdf",
  });
  expect(result?.method).toBe("pdf-text");
  expect(result?.pages).toBe(2);
  expect(result?.text).toContain("guarantee piece 2");
  expect(result?.text).toContain("First page");
  expect(result?.text).toContain("\n\n");
});

test("reads text from a receipt image with OCR", async () => {
  const bytes = await readFile(join(fixtures, "receipt.png"));
  const result = await extractText({
    bytes,
    mediaType: "image/png",
    name: "receipt.png",
  });
  expect(result?.method).toBe("ocr");
  expect(result?.pages).toBe(1);
  expect(result?.text).toContain("TOTAL");
}, 30_000);

test("reads plain text files", async () => {
  tempDir = await mkdtemp(join(tmpdir(), "felis-extract-"));
  const path = join(tempDir, "notes.txt");
  await writeFile(path, "Une note en français.", "utf8");
  const bytes = await readFile(path);
  const result = await extractText({
    bytes,
    mediaType: "text/plain",
    name: "notes.txt",
  });
  expect(result).toEqual({
    text: "Une note en français.",
    method: "plain",
    pages: 1,
  });
});

test("returns null for unsupported files", async () => {
  const result = await extractText({
    bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
    mediaType: "application/zip",
    name: "archive.zip",
  });
  expect(result).toBeNull();
  expect(readableMediaType("application/zip", "archive.zip")).toBe(false);
  expect(
    readableMediaType(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "contract.docx",
    ),
  ).toBe(true);
});

test("reports a corrupt PDF as unreadable", async () => {
  const failure = extractText({
    bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]),
    mediaType: "application/pdf",
    name: "broken.pdf",
  });
  await expect(failure).rejects.toBeInstanceOf(AppError);
  await expect(failure).rejects.toMatchObject({
    code: "DOCUMENT_UNREADABLE",
    key: "library:errors.documentUnreadable",
  });
});
