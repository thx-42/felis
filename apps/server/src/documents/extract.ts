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
  /** Content seen in the file that could not be read into its text. */
  unread?: string[];
};

const DOCX_MEDIA_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const IMAGE_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PLAIN_EXTENSIONS = [".md", ".txt"];
const MAX_EMAIL_DEPTH = 2;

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
type OfficeFormat = Exclude<Format, "eml">;

function formatOf(type: string, name: string): Format | undefined {
  if (name.endsWith(".htm") || type === "application/xhtml+xml") return "html";
  return (Object.keys(formats) as Format[]).find(
    (key) => formats[key] === type || name.endsWith(`.${key}`),
  );
}

function unreadNote(unread: string[]): string {
  return `[unread: ${unread.join("; ")}]`;
}

function attachmentBody(
  attachment: { content: Buffer; contentType: string; filename?: string },
  depth: number,
  unread: string[],
): Promise<string | null> {
  const name = attachment.filename?.trim() || "attachment";
  if (
    depth >= MAX_EMAIL_DEPTH ||
    attachment.content.length === 0 ||
    !readableMediaType(attachment.contentType, name)
  )
    return Promise.resolve(null);
  return extractTextAt(
    {
      bytes: new Uint8Array(attachment.content),
      mediaType: attachment.contentType,
      name,
    },
    depth + 1,
  ).then(
    (extracted) => {
      if (!extracted) return null;
      if (extracted.unread)
        unread.push(...extracted.unread.map((item) => `${name}: ${item}`));
      return extracted.text.trim() === "" ? null : extracted.text;
    },
    () => null,
  );
}

async function extractEmail(
  bytes: Uint8Array,
  depth: number,
): Promise<Extracted> {
  const { simpleParser } = await import("mailparser");
  const mail = await simpleParser(Buffer.from(bytes));
  const to = [mail.to]
    .flat()
    .map((address) => address?.text)
    .join(", ");
  const lines = [
    `From: ${mail.from?.text ?? ""}`,
    `To: ${to}`,
    `Date: ${mail.date?.toISOString() ?? ""}`,
    `Subject: ${mail.subject ?? ""}`,
    "",
    mail.text ?? "",
  ];
  const unread: string[] = [];
  for (const [index, item] of mail.attachments.entries()) {
    const name = item.filename?.trim() || `attachment ${index + 1}`;
    lines.push("", `Attachment: ${name}`);
    const body = await attachmentBody(
      { content: item.content, contentType: item.contentType, filename: name },
      depth,
      unread,
    );
    if (body) lines.push(body);
    else unread.push(`attachment ${name}`);
  }
  if (unread.length) lines.push("", unreadNote(unread));
  return {
    text: lines.join("\n"),
    method: "email",
    pages: 1,
    ...(unread.length ? { unread } : {}),
  };
}

async function extractFormat(
  bytes: Uint8Array,
  fileType: OfficeFormat,
): Promise<Extracted> {
  const buffer = Buffer.from(bytes);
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

function mergePage(
  native: string,
  ocr: PageOcr,
  page: number,
  unread: string[],
): { text: string; usedOcr: boolean } {
  if (ocr.images === 0) return { text: native, usedOcr: false };
  if (ocr.text.trim() === "") {
    unread.push(`page ${page} image`);
    return { text: native, usedOcr: false };
  }
  if (ocr.failed > 0) unread.push(`page ${page} image`);
  const trimmed = native.trim();
  return {
    text: trimmed ? `${native}\n${ocr.text}` : ocr.text,
    usedOcr: true,
  };
}

async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const doc = await getDocumentProxy(bytes);
  try {
    const { totalPages, text } = await extractPdfText(doc, {
      mergePages: false,
    });
    const pages: string[] = [];
    const unread: string[] = [];
    let usedOcr = false;
    for (const [index, pageText] of text.entries()) {
      const ocr = await ocrPage(doc, index + 1);
      const page = mergePage(pageText ?? "", ocr, index + 1, unread);
      if (page.usedOcr) usedOcr = true;
      pages.push(page.text);
    }
    const body = pages.join("\n\n");
    return {
      text: unread.length ? `${body}\n\n${unreadNote(unread)}` : body,
      method: usedOcr ? "ocr" : "pdf-text",
      pages: totalPages,
      pageTexts: pages,
      ...(unread.length ? { unread } : {}),
    };
  } finally {
    await doc.loadingTask.destroy();
  }
}

async function extractDocx(bytes: Uint8Array): Promise<Extracted> {
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return { text: result.value, method: "docx", pages: 1 };
}

async function extractTextAt(
  input: { bytes: Uint8Array; mediaType: string; name: string },
  depth: number,
): Promise<Extracted | null> {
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
  if (format === "eml") {
    return unreadable(extractEmail(input.bytes, depth));
  }
  if (format) return unreadable(extractFormat(input.bytes, format));
  if (isPlain(type, lowerName)) {
    const text = new TextDecoder("utf-8").decode(input.bytes);
    return { text, method: "plain", pages: 1 };
  }
  return null;
}

export async function extractText(input: {
  bytes: Uint8Array;
  mediaType: string;
  name: string;
}): Promise<Extracted | null> {
  return extractTextAt(input, 0);
}
