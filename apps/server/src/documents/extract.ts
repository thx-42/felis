import mammoth from "mammoth";
import {
  extractImages,
  extractText as extractPdfText,
  getDocumentProxy,
} from "unpdf";
import type { PDFDocumentProxy } from "unpdf/pdfjs";
import { AppError } from "../errors.ts";
import { recognize } from "./ocr.ts";

export type ReadMethod = "pdf-text" | "ocr" | "docx" | "plain";
export type Extracted = { text: string; method: ReadMethod; pages: number };

const DOCX_MEDIA_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const IMAGE_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PLAIN_EXTENSIONS = [".md", ".txt", ".csv"];
const MIN_PAGE_TEXT_CHARS = 20;
const MAX_OCR_PAGES = 20;

function normalizeMediaType(mediaType: string): string {
  return mediaType.split(";")[0]?.trim().toLowerCase() ?? "";
}

function isDocx(mediaType: string, lowerName: string): boolean {
  return mediaType === DOCX_MEDIA_TYPE || lowerName.endsWith(".docx");
}

function isPlain(mediaType: string, lowerName: string): boolean {
  return (
    mediaType.startsWith("text/") ||
    mediaType === "application/json" ||
    PLAIN_EXTENSIONS.some((extension) => lowerName.endsWith(extension))
  );
}

export function readableMediaType(mediaType: string, name: string): boolean {
  const type = normalizeMediaType(mediaType);
  const lowerName = name.toLowerCase();
  return (
    type === "application/pdf" ||
    IMAGE_MEDIA_TYPES.has(type) ||
    isDocx(type, lowerName) ||
    isPlain(type, lowerName)
  );
}

async function unreadable<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      "DOCUMENT_UNREADABLE",
      "library:errors.documentUnreadable",
      { cause: error },
    );
  }
}

function nonBlankLength(text: string): number {
  return text.replace(/\s/g, "").length;
}

async function ocrPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
): Promise<string | null> {
  const images = await extractImages(doc, pageNumber, { format: "png" });
  if (images.length === 0) {
    return null;
  }
  const texts: string[] = [];
  for (const image of images) {
    const text = await recognize(image.data);
    if (text !== "") {
      texts.push(text);
    }
  }
  return texts.join("\n");
}

function combinePageText(text: string, recognized: string): string {
  if (recognized.trim() === "") return text;
  if (text.trim() === "") return recognized;
  return `${text.trimEnd()}\n${recognized}`;
}

async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const doc = await getDocumentProxy(bytes);
  try {
    const { totalPages, text } = await extractPdfText(doc, {
      mergePages: false,
    });
    const pages: string[] = [];
    let usedOcr = false;
    let ocrPages = 0;
    for (const [index, pageText] of text.entries()) {
      if (nonBlankLength(pageText) >= MIN_PAGE_TEXT_CHARS) {
        pages.push(pageText);
        continue;
      }
      if (ocrPages >= MAX_OCR_PAGES) {
        pages.push(pageText);
        continue;
      }
      const ocrText = await ocrPage(doc, index + 1);
      if (ocrText === null) {
        pages.push(pageText);
        continue;
      }
      ocrPages += 1;
      usedOcr = true;
      pages.push(combinePageText(pageText, ocrText));
    }
    return {
      text: pages.join("\n\n"),
      method: usedOcr ? "ocr" : "pdf-text",
      pages: totalPages,
    };
  } finally {
    await doc.loadingTask.destroy();
  }
}

async function extractDocx(bytes: Uint8Array): Promise<Extracted> {
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return { text: result.value, method: "docx", pages: 1 };
}

export async function extractText(input: {
  bytes: Uint8Array;
  mediaType: string;
  name: string;
}): Promise<Extracted | null> {
  const type = normalizeMediaType(input.mediaType);
  const lowerName = input.name.toLowerCase();
  if (type === "application/pdf") {
    return unreadable(extractPdf(input.bytes));
  }
  if (IMAGE_MEDIA_TYPES.has(type)) {
    return unreadable(
      recognize(input.bytes).then((text) => ({
        text,
        method: "ocr" as const,
        pages: 1,
      })),
    );
  }
  if (isDocx(type, lowerName)) {
    return unreadable(extractDocx(input.bytes));
  }
  if (isPlain(type, lowerName)) {
    const text = new TextDecoder("utf-8").decode(input.bytes);
    return { text, method: "plain", pages: 1 };
  }
  return null;
}
