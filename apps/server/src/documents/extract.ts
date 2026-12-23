import type { DocumentReadMethod } from "@felis/shared";
import mammoth from "mammoth";
import { AppError } from "../errors.ts";
import { extractPdf } from "./extract-pdf.ts";
import { recognize } from "./ocr.ts";
import { assertUnpacks, maxUnpacked } from "./unpack-limit.ts";
import { unreadNote } from "./unread-note.ts";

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

type ExtractInput = {
  bytes: Uint8Array;
  mediaType: string;
  name: string;
  /** The scanned pages past this much text are left unread. */
  enoughChars?: number;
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
  const doc = await parseOffice(buffer, {
    fileType,
    decompressionLimits: { maxUncompressedBytes: maxUnpacked },
  });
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

/**
 * UTF-8, else the Windows encoding older exports use: accents survive. One
 * damaged byte in an UTF-8 text does not make it a Windows one.
 */
function decodeText(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  const damaged = text.match(/\uFFFD/gu)?.length ?? 0;
  const accented = text.match(/[^\p{ASCII}\uFFFD]/gu)?.length ?? 0;
  return damaged > accented
    ? new TextDecoder("windows-1252").decode(bytes)
    : text;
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

async function extractDocx(bytes: Uint8Array): Promise<Extracted> {
  await assertUnpacks(bytes);
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return { text: result.value, method: "docx", pages: 1 };
}

async function extractTextAt(
  input: ExtractInput,
  depth: number,
): Promise<Extracted | null> {
  const type = normalizeMediaType(input.mediaType);
  const lowerName = input.name.toLowerCase();
  if (type === "application/pdf") {
    return unreadable(extractPdf(input.bytes, input.enoughChars));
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
    const text = decodeText(input.bytes);
    return { text, method: "plain", pages: 1 };
  }
  return null;
}

export async function extractText(
  input: ExtractInput,
): Promise<Extracted | null> {
  return extractTextAt(input, 0);
}
