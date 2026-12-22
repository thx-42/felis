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

type PdfImage = { width: number; height: number; data: Buffer };

function pngImage(png: Buffer): PdfImage {
  let offset = 8;
  let width = 0;
  let height = 0;
  const chunks: Buffer[] = [];
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === "IDAT") {
      chunks.push(data);
    }
    offset += 12 + length;
  }
  return { width, height, data: Buffer.concat(chunks) };
}

function mixedPdf(text: string, png: Buffer): Buffer {
  const image = pngImage(png);
  const content = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET\nq 400 0 0 186 72 400 cm /Im0 Do Q`;
  const objects: Buffer[] = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> /XObject << /Im0 6 0 R >> >> /Contents 4 0 R >>",
    ),
    Buffer.from(
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    ),
    Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${image.width} >> /Length ${image.data.length} >>\nstream\n`,
      ),
      image.data,
      Buffer.from("\nendstream"),
    ]),
  ];
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [0];
  let length = parts[0]?.length ?? 0;
  for (const [index, body] of objects.entries()) {
    offsets.push(length);
    const chunk = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`),
      body,
      Buffer.from("\nendobj\n"),
    ]);
    parts.push(chunk);
    length += chunk.length;
  }
  const xref = [
    `xref\n0 ${objects.length + 1}\n`,
    "0000000000 65535 f \n",
    ...offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`,
  ].join("");
  parts.push(Buffer.from(xref));
  return Buffer.concat(parts);
}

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

test("keeps extracted text when a page also needs OCR", async () => {
  const png = await readFile(join(fixtures, "receipt.png"));
  const bytes = mixedPdf("Ref 42", png);
  const result = await extractText({
    bytes,
    mediaType: "application/pdf",
    name: "mixed.pdf",
  });
  expect(result?.method).toBe("ocr");
  expect(result?.pages).toBe(1);
  expect(result?.text).toContain("Ref 42");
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

test("a damaged image fails alone: the server and the next image go on", async () => {
  const png = await readFile(join(fixtures, "receipt.png"));
  await expect(
    extractText({
      bytes: png.subarray(0, 60),
      mediaType: "image/png",
      name: "damaged.png",
    }),
  ).rejects.toMatchObject({ code: "DOCUMENT_UNREADABLE" });
  const next = await extractText({
    bytes: png,
    mediaType: "image/png",
    name: "receipt.png",
  });
  expect(next?.method).toBe("ocr");
  expect(next?.text).not.toBe("");
});
