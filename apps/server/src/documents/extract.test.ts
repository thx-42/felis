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

test.each(["xlsx", "ods", "odt", "pptx", "csv"] as const)(
  "reads %s rows and text",
  async (format) => {
    const { parseOffice } = await import("officeparser");
    const csv = Buffer.from("Item,Qty\nZorblax,42");
    const doc = await parseOffice(csv, { fileType: "csv" });
    const bytes = format === "csv" ? csv : (await doc.to(format)).value;
    if (typeof bytes === "string") throw Error("Expected binary output");
    const name = `data.${format}`;
    expect(readableMediaType("", name)).toBe(true);
    const result = await extractText({ bytes, mediaType: "", name });
    expect(result?.text).toContain("Zorblax");
    if (format !== "pptx" && format !== "odt")
      expect(result?.text).toContain("Item\tQty\nZorblax\t42");
  },
);
test("reads HTML without tags or scripts", async () => {
  const result = await extractText({
    bytes: Buffer.from("<script>bad()</script><p>A &amp; B</p>"),
    mediaType: "text/html",
    name: "page",
  });
  expect(result?.text.trim()).toBe("A & B");
});
test("reads MIME headers, body and attachment names", async () => {
  const bytes = Buffer.from(
    [
      "From: a@example.test",
      "To: b@example.test",
      "Subject: Test",
      "Date: Mon, 1 Jan 2024 12:00:00 +0000",
      "MIME-Version: 1.0",
      "Content-Type: multipart/mixed; boundary=part",
      "",
      "--part",
      "Content-Type: text/plain",
      "",
      "Hello",
      "--part",
      "Content-Type: application/octet-stream",
      "Content-Disposition: attachment; filename=test.xyz",
      "",
      "abc",
      "--part--",
      "",
    ].join("\r\n"),
  );
  const result = await extractText({
    bytes,
    name: "message.eml",
    mediaType: "",
  });
  expect(result?.text).toMatch(
    /a@example.test.*b@example.test.*2024-01-01.*Test.*Hello.*test.xyz/s,
  );
});

test("reads both native text and a scanned image on a mixed PDF page, keeping short text when a logo is unreadable", async () => {
  const bytes = await readFile(join(fixtures, "mixed.pdf"));
  const result = await extractText({
    bytes,
    mediaType: "application/pdf",
    name: "mixed.pdf",
  });
  expect(result?.method).toBe("ocr");
  expect(result?.pages).toBe(2);
  expect(result?.pageTexts?.[0]).toContain("FACTURE N 2026-0042");
  expect(result?.pageTexts?.[0]).toContain("TOTAL");
  expect(result?.pageTexts?.[1]).toBe("Logo SARL");
  expect(result?.unread).toEqual(["page 2 image"]);
  expect(result?.text).toContain("[unread: page 2 image]");
}, 60_000);

test("reads a mail's attached invoice and reports attachments it cannot read", async () => {
  const bytes = Buffer.from(
    [
      "From: a@example.test",
      "To: b@example.test",
      "Subject: Facture",
      "Date: Mon, 1 Jan 2024 12:00:00 +0000",
      "MIME-Version: 1.0",
      "Content-Type: multipart/mixed; boundary=part",
      "",
      "--part",
      "Content-Type: text/plain",
      "",
      "Voici la facture.",
      "--part",
      "Content-Type: text/plain",
      "Content-Disposition: attachment; filename=facture.txt",
      "",
      "Facture F-9 total 100 EUR",
      "--part",
      "Content-Type: application/zip",
      "Content-Disposition: attachment; filename=archive.zip",
      "Content-Transfer-Encoding: base64",
      "",
      "UEsDBAo=",
      "--part--",
      "",
    ].join("\r\n"),
  );
  const result = await extractText({
    bytes,
    name: "message.eml",
    mediaType: "",
  });
  expect(result?.method).toBe("email");
  expect(result?.text).toContain("facture.txt");
  expect(result?.text).toContain("Facture F-9 total 100 EUR");
  expect(result?.unread).toEqual(["attachment archive.zip"]);
  expect(result?.text).toContain("[unread: attachment archive.zip]");
});
