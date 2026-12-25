import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { extractPdf } from "./extract-pdf.ts";
import { closeOcr } from "./ocr.ts";

afterAll(closeOcr);

/** The size and the pixels of a PNG, as a PDF holds them. */
function pixelsOf(png: Buffer) {
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString("ascii", at + 4, at + 8);
    if (type === "IDAT") data.push(png.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    data: Buffer.concat(data),
  };
}

/** A scan: every page is one picture, without a word of text. */
async function scan(pages: number): Promise<Uint8Array> {
  const png = await readFile(join(import.meta.dirname, "testing/receipt.png"));
  const { width, height, data } = pixelsOf(png);
  const kids = Array.from({ length: pages }, (_, index) => `${index + 5} 0 R`);
  const draw = "q 400 0 0 186 72 400 cm /Im0 Do Q";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`,
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${width} >> /Length ${data.length} >>\nstream\n`,
      ),
      data,
      Buffer.from("\nendstream"),
    ]),
    ...kids.map(
      () =>
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 3 0 R >>",
    ),
  ];
  // Without a table of contents: the parser finds the objects by itself.
  return new Uint8Array(
    Buffer.concat([
      Buffer.from("%PDF-1.4\n"),
      ...objects.flatMap((body, index) => [
        Buffer.from(`${index + 1} 0 obj\n`),
        Buffer.from(body),
        Buffer.from("\nendobj\n"),
      ]),
      Buffer.from("trailer\n<< /Root 1 0 R >>\n%%EOF\n"),
    ]),
  );
}

test("a scan is read to its last page, however long", async () => {
  const read = await extractPdf(await scan(23));
  expect(read.unread).toBeUndefined();
  expect(read.pageTexts).toHaveLength(23);
  for (const page of read.pageTexts ?? []) expect(page).toContain("TOTAL");
}, 90_000);

test("a reader that keeps only the start says which pages it left", async () => {
  const read = await extractPdf(await scan(3), 1);
  expect(read.pageTexts?.[0]).toContain("TOTAL");
  expect(read.unread).toEqual(["page 2", "page 3"]);
}, 30_000);
