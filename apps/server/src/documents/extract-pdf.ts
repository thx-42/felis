import { extractImages, extractText, getDocumentProxy } from "unpdf";
import type { PDFDocumentProxy } from "unpdf/pdfjs";
import type { Extracted } from "./extract.ts";
import { recognize } from "./ocr.ts";
import { unreadNote } from "./unread-note.ts";

const MIN_PAGE_TEXT_CHARS = 20;
/** Every scanned page is read; only a file made to never end stops here. */
const MAX_OCR_PAGES = 1000;
/** A few kilobytes can declare an image of gigabytes: it is not decoded. */
const MAX_IMAGE_PIXELS = 50_000_000;

type PageOcr = { images: number; text: string; failed: number };

async function ocrPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
): Promise<PageOcr> {
  const images = await extractImages(doc, pageNumber, { format: "png" });
  // The parser keeps each page's decoded images: a long scan would fill memory.
  (await doc.getPage(pageNumber)).cleanup();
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

const drawnOn = async (doc: PDFDocumentProxy, index: number) =>
  (await (await doc.getPage(index + 1)).getOperatorList()).fnArray.length;

/**
 * Of these pages without text nor image, those the parser left something out
 * of, as it does without a word for an image over the limit: a strict parser
 * stops there and draws less.
 */
async function lostPages(
  doc: PDFDocumentProxy,
  empty: readonly number[],
): Promise<number[]> {
  if (empty.length === 0) return [];
  let strict: PDFDocumentProxy | undefined;
  try {
    strict = await getDocumentProxy(await doc.getData(), {
      maxImageSize: MAX_IMAGE_PIXELS,
      stopAtErrors: true,
    });
    const lost: number[] = [];
    for (const index of empty)
      if ((await drawnOn(strict, index)) < (await drawnOn(doc, index)))
        lost.push(index);
    return lost;
  } catch {
    // Too damaged for a strict reading: what was read is kept, these are told.
    return [...empty];
  } finally {
    await strict?.loadingTask.destroy();
  }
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

/**
 * `enoughChars`: a reader that keeps only the start of the text does not wait
 * for the images of the pages after it.
 */
export async function extractPdf(
  bytes: Uint8Array,
  enoughChars = Number.POSITIVE_INFINITY,
): Promise<Extracted> {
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
    let ocrChars = 0;
    const empty: number[] = [];
    for (const index of readingOrder(text)) {
      const native = text[index] ?? "";
      if (ocrPages >= MAX_OCR_PAGES || ocrChars >= enoughChars) {
        if (nonBlankLength(native) < MIN_PAGE_TEXT_CHARS)
          unread.set(index, `page ${index + 1}`);
        continue;
      }
      const ocr = await ocrPage(doc, index + 1);
      if (ocr.images === 0) {
        if (nonBlankLength(native) < MIN_PAGE_TEXT_CHARS) empty.push(index);
        continue;
      }
      ocrPages += 1;
      ocrChars += ocr.text.length;
      const page = mergePage(native, ocr);
      if (page.usedOcr) usedOcr = true;
      if (page.incomplete) unread.set(index, `page ${index + 1} image`);
      pages[index] = page.text;
    }
    for (const index of await lostPages(doc, empty))
      unread.set(index, `page ${index + 1} image`);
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
