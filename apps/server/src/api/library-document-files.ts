import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { mediaTypeOf } from "../chat/uploads.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { requestLocale } from "../i18n/request-locale.ts";
import {
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_MB,
} from "../library/document-errors.ts";
import type { SessionEnv } from "./session.ts";

export const uploadLimit = bodyLimit({
  maxSize: MAX_DOCUMENT_BYTES + 1024 * 1024,
  onError: (context) =>
    context.json(
      {
        code: "DOCUMENT_TOO_LARGE",
        message: translate(
          requestLocale(context),
          "library:errors.documentTooLarge",
          { limit: MAX_DOCUMENT_MB },
        ),
      },
      413,
    ),
});

export async function sharedFile(
  context: Context<SessionEnv>,
): Promise<{ name: string; mediaType: string; bytes: Uint8Array }> {
  let form: FormData;
  try {
    form = await context.req.formData();
  } catch (cause) {
    throw new AppError("INVALID_REQUEST", "api:errors.documentMissingFile", {
      cause,
    });
  }
  const entry = form.get("file");
  if (entry === null || typeof entry === "string") {
    throw new AppError("INVALID_REQUEST", "api:errors.documentMissingFile");
  }
  const bytes = new Uint8Array(await entry.arrayBuffer());
  const mediaType = await mediaTypeOf(bytes, entry.type);
  return { name: entry.name.trim() || "document", mediaType, bytes };
}

/** Shown in the page: pictures, PDF and plain text; anything else is downloaded. */
const shownInline = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
]);

export function documentHeaders(
  mediaType: string,
  name: string,
): Record<string, string> {
  // Text is never served as what it claims (HTML would run in felis' origin).
  const text = mediaType.startsWith("text/") || mediaType.endsWith("json");
  const type = text ? "text/plain; charset=utf-8" : mediaType;
  const kind = text || shownInline.has(mediaType) ? "inline" : "attachment";
  return {
    "content-type": type,
    "content-disposition": `${kind}; filename*=UTF-8''${encodeURIComponent(name)}`,
    "x-content-type-options": "nosniff",
    // The browser's PDF viewer does not open in a sandbox; nothing else needs more.
    ...(mediaType !== "application/pdf" && {
      "content-security-policy": "sandbox; default-src 'none'",
    }),
    // A file one may no longer see must not stay in the browser's cache.
    "cache-control": "private, no-store",
  };
}

import { documentPathSchema } from "../library/document-files.ts";
export function pathOf(context: Context<SessionEnv>): string {
  const parsed = documentPathSchema.safeParse(context.req.query("path"));
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "api:errors.documentPath");
  }
  return parsed.data;
}
