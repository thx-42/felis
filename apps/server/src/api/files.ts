import { uploadMaxBytes } from "@felis/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { listUploads, readUpload, saveUpload } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { requestLocale } from "../i18n/request-locale.ts";
import type { SessionEnv } from "./session.ts";

const sizeLimit = bodyLimit({
  maxSize: uploadMaxBytes,
  onError: (context) =>
    context.json(
      {
        code: "FILE_TOO_LARGE",
        message: translate(requestLocale(context), "api:errors.fileTooLarge"),
      },
      413,
    ),
});

/** Shown in the page; anything else is downloaded. */
const inline = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

function disposition(name: string, mediaType: string): string {
  const kind = inline.has(mediaType) ? "inline" : "attachment";
  return `${kind}; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function fileNameOf(header: string | undefined): string {
  try {
    return decodeURIComponent(header ?? "");
  } catch (cause) {
    throw new AppError("INVALID_REQUEST", "api:errors.badFileName", { cause });
  }
}

/** Files sent in conversations (T11). */
export function fileRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .post("/threads/:id/files", sizeLimit, async (context) => {
      const sent = await saveUpload(db, dataDir, {
        userId: context.var.userId,
        threadId: context.req.param("id"),
        name: fileNameOf(context.req.header("x-file-name")),
        contentType: context.req.header("content-type") ?? "",
        bytes: new Uint8Array(await context.req.arrayBuffer()),
      });
      return context.json(sent, 201);
    })
    .get("/workspaces/:ws/files", (context) =>
      context.json({
        files: listUploads(
          db,
          context.var.userId,
          context.req.param("ws"),
          context.req.query("q") ?? "",
        ),
      }),
    )
    .get("/files/:id", async (context) => {
      const { file, bytes } = await readUpload(db, dataDir, {
        userId: context.var.userId,
        id: context.req.param("id"),
      });
      return new Response(new Uint8Array(bytes), {
        headers: {
          "content-type": file.mediaType,
          "content-disposition": disposition(file.name, file.mediaType),
          "x-content-type-options": "nosniff",
          "content-security-policy": "sandbox; default-src 'none'",
          "cache-control": "private, max-age=3600",
        },
      });
    });
}
