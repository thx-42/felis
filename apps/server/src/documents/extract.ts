import type { DocumentReadMethod } from "@felis/shared";
import mammoth from "mammoth";
import {
  extractImages,
  extractText as extractPdfText,
  getDocumentProxy,
} from "unpdf";
import type { PDFDocumentProxy } from "unpdf/pdfjs";
import { AppError } from "../errors.ts";
import { recognize } from "./ocr.ts";

export type ReadMethod = DocumentReadMethod;
export type Extracted = {
  text: string;
  method: ReadMethod;
  pages: number;
  /** Each page's text, for a PDF: a scanned batch is cut on them. */
  pageTexts?: string[];
};

const DOCX_MEDIA_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const IMAGE_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PLAIN_EXTENSIONS = [".md", ".txt"];
const MIN_PAGE_TEXT_CHARS = 20;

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

const formats = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
  odt: "application/vnd.oasis.opendocument.text",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  html: "text/html",
  eml: "message/rfc822",
} as const;
type Format = keyof typeof formats;
function formatOf(type: string, name: string) {
  if (name.endsWith(".htm") || type === "application/xhtml+xml") return "html";
  return (Object.keys(formats) as Format[]).find(
    (key) => formats[key] === type || name.endsWith(`.${key}`),
  );
}

async function extractFormat(
  bytes: Uint8Array,
  fileType: Format,
): Promise<Extracted> {
  const buffer = Buffer.from(bytes);
  if (fileType === "eml") {
    const { simpleParser } = await import("mailparser");
    const mail = await simpleParser(buffer);
    const to = [mail.to]
      .flat()
      .map((address) => address?.text)
      .join(", ");
    const text = [
      `From: ${mail.from?.text ?? ""}`,
      `To: ${to}`,
      `Date: ${mail.date?.toISOString() ?? ""}`,
      `Subject: ${mail.subject ?? ""}`,
      "",
      mail.text,
      ...mail.attachments.map((item) => item.filename),
    ].join("\n");
    return { text, method: "email", pages: 1 };
  }
  const { parseOffice } = await import("officeparser");
  const doc = await parseOffice(buffer, { fileType });
  const method =
    fileType === "xlsx" || fileType === "ods" || fileType === "csv"
      ? "spreadsheet"
      : fileType;
  return {
    text: (await doc.to("text")).value,
    method,
    pages:
      method === "spreadsheet" || method === "pptx"
        ? Math.max(1, doc.content.length)
        : 1,
  };
}

export function readableMediaType(mediaType: string, name: string): boolean {
  const type = normalizeMediaType(mediaType);
  const lowerName = name.toLowerCase();
  return (
    type === "application/pdf" ||
    IMAGE_MEDIA_TYPES.has(type) ||
    isDocx(type, lowerName) ||
    !!formatOf(type, lowerName) ||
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

async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const doc = await getDocumentProxy(bytes);
  try {
    const { totalPages, text } = await extractPdfText(doc, {
      mergePages: false,
    });
    const pages: string[] = [];
    let usedOcr = false;
    for (const [index, pageText] of text.entries()) {
      if (nonBlankLength(pageText) >= MIN_PAGE_TEXT_CHARS) {
        pages.push(pageText);
        continue;
      }
      const ocrText = await ocrPage(doc, index + 1);
      if (ocrText === null) {
        pages.push(pageText);
      } else {
        usedOcr = true;
        pages.push(ocrText);
      }
    }
    return {
      text: pages.join("\n\n"),
      method: usedOcr ? "ocr" : "pdf-text",
      pages: totalPages,
      pageTexts: pages,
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
  const format = formatOf(type, lowerName);
  if (format) return unreadable(extractFormat(input.bytes, format));
  if (isPlain(type, lowerName)) {
    const text = new TextDecoder("utf-8").decode(input.bytes);
    return { text, method: "plain", pages: 1 };
  }
  return null;
}
