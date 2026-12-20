import {
  addDocumentNoteSchema,
  documentDetailSchema,
  documentListSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { mediaTypeOf } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { requestLocale } from "../i18n/request-locale.ts";
import {
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_MB,
} from "../library/document-errors.ts";
import { documentPathSchema } from "../library/document-files.ts";
import {
  addDocument,
  listDocuments,
  noteDocument,
  readDocument,
  readDocumentFile,
  searchDocuments,
} from "../library/document-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { personalHome } from "../memory/personal-memory.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type LibraryContext = Context<SessionEnv>;
type ResolveTarget = (context: LibraryContext) => LibraryTarget;

const uploadLimit = bodyLimit({
  maxSize: MAX_DOCUMENT_BYTES + 1024 * 1024,
  onError: (context) =>
    context.json(
      {
        code: "DOCUMENT_TOO_LARGE",
        message: translate(
          requestLocale(context),
          "library:errors.documentTooLarge",
          {
            limit: MAX_DOCUMENT_MB,
          },
        ),
      },
      413,
    ),
});

function workspaceTarget(db: Database): ResolveTarget {
  return (context) => {
    const workspaceId = context.req.param("ws") ?? "";
    requireMember(db, context.var.userId, workspaceId);
    return workspaceId;
  };
}

function personalAgentTarget(db: Database): ResolveTarget {
  return (context) => {
    const agentId = context.req.param("id") ?? "";
    const home = personalHome(db, context.var.userId, agentId);
    return { kind: "agent", id: home.agentId };
  };
}

function pathOf(context: LibraryContext): string {
  const parsed = documentPathSchema.safeParse(context.req.query("path"));
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "api:errors.documentPath");
  }
  return parsed.data;
}

const handleOf = (db: Database, userId: string) =>
  db.select({ handle: user.handle }).from(user).where(eq(user.id, userId)).get()
    ?.handle ?? "human";

async function sharedFile(
  context: LibraryContext,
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

function documentHeaders(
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

/** The Files tab of a workspace library and a personal agent's library (D-290). */
function mountDocuments(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveTarget,
) {
  return new Hono<SessionEnv>()
    .get(`${prefix}/documents`, async (context) => {
      const target = resolve(context);
      const query = (context.req.query("q") ?? "").slice(0, 200).trim();
      const documents =
        query === ""
          ? await listDocuments({ db, dataDir }, target)
          : searchDocuments(db, target, query);
      return context.json(documentListSchema.parse({ documents }));
    })
    .get(`${prefix}/documents/one`, async (context) => {
      const target = resolve(context);
      const doc = await readDocument({ db, dataDir }, target, pathOf(context));
      return context.json(documentDetailSchema.parse(doc));
    })
    .get(`${prefix}/documents/file`, async (context) => {
      const target = resolve(context);
      const file = await readDocumentFile(
        { db, dataDir },
        target,
        pathOf(context),
      );
      return new Response(new Uint8Array(file.bytes), {
        headers: documentHeaders(file.mediaType, file.name),
      });
    })
    .post(`${prefix}/documents`, uploadLimit, async (context) => {
      const target = resolve(context);
      const file = await sharedFile(context);
      const doc = await addDocument({ db, dataDir }, target, {
        name: file.name,
        mediaType: file.mediaType,
        bytes: file.bytes,
        source: "upload",
      });
      return context.json(documentDetailSchema.parse(doc), 201);
    })
    .post(
      `${prefix}/documents/notes`,
      jsonBody(addDocumentNoteSchema),
      async (context) => {
        const target = resolve(context);
        const doc = await noteDocument(
          { db, dataDir },
          target,
          pathOf(context),
          {
            body: context.req.valid("json").body,
            by: handleOf(db, context.var.userId),
          },
        );
        return context.json(documentDetailSchema.parse(doc));
      },
    );
}

export function libraryDocumentRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>()
    .route(
      "/",
      mountDocuments(
        db,
        dataDir,
        "/workspaces/:ws/library",
        workspaceTarget(db),
      ),
    )
    .route(
      "/",
      mountDocuments(
        db,
        dataDir,
        "/agents/:id/library",
        personalAgentTarget(db),
      ),
    );
}
