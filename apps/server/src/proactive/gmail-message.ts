import { z } from "zod";
import type { Mail, MailAttachment } from "./imap.ts";

const headerSchema = z.object({ name: z.string(), value: z.string() });

type Header = z.infer<typeof headerSchema>;

type Part = {
  mimeType?: string | undefined;
  filename?: string | undefined;
  headers?: Header[] | undefined;
  body?:
    | {
        attachmentId?: string | undefined;
        data?: string | undefined;
        size?: number | undefined;
      }
    | undefined;
  parts?: Part[] | undefined;
};

const partSchema: z.ZodType<Part> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    headers: z.array(headerSchema).optional(),
    body: z
      .object({
        attachmentId: z.string().min(1).optional(),
        data: z.string().optional(),
        size: z.number().nonnegative().optional(),
      })
      .optional(),
    parts: z.array(partSchema).optional(),
  }),
);

export const messageSchema = z.object({
  id: z.string().min(1),
  historyId: z.string().optional(),
  payload: partSchema.optional(),
});

export type GmailMessage = z.infer<typeof messageSchema>;

const maxTextLength = 100_000;

function headerValue(headers: Header[], name: string): string {
  const wanted = name.toLowerCase();
  return (
    headers.find((header) => header.name.toLowerCase() === wanted)?.value ?? ""
  );
}

function isoDate(headers: Header[]): string | null {
  const value = headerValue(headers, "date");
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function decoded(part: Part): string {
  const data = part.body?.data;
  return data ? Buffer.from(data, "base64url").toString("utf8") : "";
}

/** The first matching body part, ignoring attachments. */
function findPart(part: Part, mimeType: string): Part | null {
  if (part.mimeType === mimeType && part.body?.data && !part.filename) {
    return part;
  }
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found) {
      return found;
    }
  }
  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mailText(payload: Part | undefined): string {
  if (!payload) {
    return "";
  }
  const plain = findPart(payload, "text/plain");
  const html = plain ? null : findPart(payload, "text/html");
  const text = plain ? decoded(plain) : html ? stripHtml(decoded(html)) : "";
  return text.slice(0, maxTextLength);
}

type AttachmentReader = (id: string) => Promise<Uint8Array | undefined>;
function attachmentsOf(
  payload: Part | undefined,
  read?: AttachmentReader,
): MailAttachment[] {
  const attachments: MailAttachment[] = [];
  const walk = (part: Part): void => {
    if (part.filename) {
      attachments.push(
        Object.defineProperty(
          {
            filename: part.filename,
            contentType: part.mimeType ?? "application/octet-stream",
            size: part.body?.size ?? 0,
          },
          "read",
          {
            value: async () =>
              part.body?.data
                ? Buffer.from(part.body.data, "base64url")
                : part.body?.attachmentId
                  ? read?.(part.body.attachmentId)
                  : undefined,
          },
        ),
      );
    }
    for (const child of part.parts ?? []) {
      walk(child);
    }
  };
  if (payload) {
    walk(payload);
  }
  return attachments;
}

/** One Gmail message as the sensor's common mail shape. */
export function toMail(message: GmailMessage, read?: AttachmentReader): Mail {
  const headers = message.payload?.headers ?? [];
  return {
    // Gmail has no IMAP UID.
    uid: 0,
    messageId: headerValue(headers, "message-id") || null,
    from: headerValue(headers, "from"),
    to: headerValue(headers, "to"),
    subject: headerValue(headers, "subject"),
    date: isoDate(headers),
    text: mailText(message.payload),
    attachments: attachmentsOf(message.payload, read),
  };
}
