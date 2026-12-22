import { extractImages, extractText, getDocumentProxy } from "unpdf";
import type { PDFDocumentProxy } from "unpdf/pdfjs";
import type { Extracted } from "./extract.ts";
import { recognize } from "./ocr.ts";
import { unreadNote } from "./unread-note.ts";

const MIN_PAGE_TEXT_CHARS = 20;
/** Reading images is slow: a file never holds the queue for more pages. */
const MAX_OCR_PAGES = 20;
/** A few kilobytes can declare an image of gigabytes: it is not decoded. */
const MAX_IMAGE_PIXELS = 50_000_000;

type PageOcr = { images: number; text: string; failed: number };

async function ocrPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
): Promise<PageOcr> {
  const images = await extractImages(doc, pageNumber, { format: "png" });
  const texts: string[] = [];
  let failed = 0;
  for (const image of images) {
    try {
      const text = await recognize(image.data);
      if (text !== "") texts.push(text);
    } catch {
      failed += 1;
    }
  }
  return { images: images.length, text: texts.join("\n"), failed };
}

function nonBlankLength(text: string): number {
  return text.replace(/\s/g, "").length;
}

function mergePage(
  native: string,
  ocr: PageOcr,
): { text: string; usedOcr: boolean; incomplete: boolean } {
  if (ocr.text.trim() === "")
    return { text: native, usedOcr: false, incomplete: true };
  return {
    text: native.trim() ? `${native.trimEnd()}\n${ocr.text}` : ocr.text,
    usedOcr: true,
    incomplete: ocr.failed > 0,
  };
}

/** Scanned pages come first: a logo never takes the place of one of them. */
function readingOrder(texts: readonly string[]): number[] {
  const scanned = (index: number) =>
    nonBlankLength(texts[index] ?? "") < MIN_PAGE_TEXT_CHARS;
  const all = texts.map((_, index) => index);
  return [...all.filter(scanned), ...all.filter((index) => !scanned(index))];
}

export async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const doc = await getDocumentProxy(bytes, {
    maxImageSize: MAX_IMAGE_PIXELS,
  });
  try {
    const { totalPages, text } = await extractText(doc, {
      mergePages: false,
    });
    const pages = [...text];
    const unread = new Map<number, string>();
    let usedOcr = false;
    let ocrPages = 0;
    for (const index of readingOrder(text)) {
      const native = text[index] ?? "";
      if (ocrPages >= MAX_OCR_PAGES) {
        if (nonBlankLength(native) < MIN_PAGE_TEXT_CHARS)
          unread.set(index, `page ${index + 1}`);
        continue;
      }
      const ocr = await ocrPage(doc, index + 1);
      if (ocr.images === 0) continue;
      ocrPages += 1;
      const page = mergePage(native, ocr);
      if (page.usedOcr) usedOcr = true;
      if (page.incomplete) unread.set(index, `page ${index + 1} image`);
      pages[index] = page.text;
    }
    const missing = [...unread]
      .sort(([left], [right]) => left - right)
      .map(([, what]) => what);
    const body = pages.join("\n\n");
    return {
      text: missing.length ? `${body}\n\n${unreadNote(missing)}` : body,
      method: usedOcr ? "ocr" : "pdf-text",
      pages: totalPages,
      pageTexts: pages,
      ...(missing.length ? { unread: missing } : {}),
    };
  } finally {
    await doc.loadingTask.destroy();
  }
}
