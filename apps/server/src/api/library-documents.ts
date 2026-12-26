import {
  addDocumentNoteSchema,
  type DocumentSummary,
  documentDetailSchema,
  documentListSchema,
  renameDocumentSchema,
  setDocumentPeopleSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { user } from "../db/schema.ts";

import { discoveries } from "../library/discoveries.ts";

import { setDocumentPeople } from "../library/document-people.ts";
import { retryReading } from "../library/document-progress.ts";
import { renameDocument } from "../library/document-rename.ts";
import {
  addDocument,
  listDocuments,
  noteDocument,
  readDocument,
  readDocumentFile,
  searchDocuments,
} from "../library/document-store.ts";
import { enrichDocumentSummaries } from "../library/document-summaries.ts";
import { knowledge } from "../library/knowledge.ts";
import { type LibraryTarget, readNoteContent } from "../library/note-file.ts";
import { personalHome } from "../memory/personal-memory.ts";
import { type CardViewer, viewerOf } from "../people/card-access.ts";
import { requireRight } from "../roles/role-guard.ts";
import { documentTrashRoutes } from "./document-trash.ts";
import { dossierRoutes } from "./dossiers.ts";
import { confidenceRoutes } from "./library-confidence.ts";
import {
  documentHeaders,
  pathOf,
  sharedFile,
  uploadLimit,
} from "./library-document-files.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type LibraryContext = Context<SessionEnv>;
export type LibraryAccess = {
  target: LibraryTarget;
  workspaceId: string;
  memberId: string;
  viewer: CardViewer;
};
export type ResolveAccess = (context: LibraryContext) => LibraryAccess;

function workspaceTarget(db: Database): ResolveAccess {
  return (context) => {
    const workspaceId = context.req.param("ws") ?? "";
    const member = requireMember(db, context.var.userId, workspaceId);
    return {
      target: workspaceId,
      workspaceId,
      memberId: member.id,
      viewer: viewerOf(db, workspaceId, member.id),
    };
  };
}

function personalAgentTarget(db: Database): ResolveAccess {
  return (context) => {
    const agentId = context.req.param("id") ?? "";
    const home = personalHome(db, context.var.userId, agentId);
    return {
      target: { kind: "agent", id: home.agentId },
      workspaceId: home.homeWorkspaceId,
      memberId: home.ownerMemberId,
      viewer: viewerOf(db, home.homeWorkspaceId, home.ownerMemberId),
    };
  };
}

const handleOf = (db: Database, userId: string) =>
  db.select({ handle: user.handle }).from(user).where(eq(user.id, userId)).get()
    ?.handle ?? "human";

/** Lists, searches, reads a file and serves its raw bytes. */
function mountDocumentReads(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
) {
  return new Hono<SessionEnv>()
    .get(`${prefix}/documents`, async (context) => {
      const access = resolve(context);
      const query = (context.req.query("q") ?? "").slice(0, 200).trim();
      let documents: DocumentSummary[];
      if (query === "") {
        documents = await listDocuments({ db, dataDir }, access.target, {
          viewer: access.viewer,
        });
      } else {
        const hits = searchDocuments(db, access.target, query);
        documents = await enrichDocumentSummaries(
          { db, dataDir },
          access.target,
          hits,
          { viewer: access.viewer },
        );
      }
      return context.json(documentListSchema.parse({ documents }));
    })
    .get(`${prefix}/documents/one`, async (context) => {
      const access = resolve(context);
      const doc = await readDocument(
        { db, dataDir },
        access.target,
        pathOf(context),
        { viewer: access.viewer },
      );
      return context.json(documentDetailSchema.parse(doc));
    })
    .get(`${prefix}/documents/file`, async (context) => {
      const access = resolve(context);
      const file = await readDocumentFile(
        { db, dataDir },
        access.target,
        pathOf(context),
      );
      return new Response(new Uint8Array(file.bytes), {
        headers: documentHeaders(file.mediaType, file.name),
      });
    });
}

/** A human fixes the people of a document by hand. */
function mountDocumentPeople(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
  masker: Masker,
) {
  return new Hono<SessionEnv>().put(
    `${prefix}/documents/people`,
    jsonBody(setDocumentPeopleSchema),
    async (context) => {
      const access = resolve(context);
      const body = context.req.valid("json");
      await setDocumentPeople(
        { db, dataDir },
        access.target,
        { path: body.path, people: body.people },
        { viewer: access.viewer, memberId: access.memberId, masker },
      );
      const doc = await readDocument(
        { db, dataDir },
        access.target,
        body.path,
        { viewer: access.viewer },
      );
      return context.json(documentDetailSchema.parse(doc));
    },
  );
}

/** Uploads a file and adds a signed note to one. */
function mountDocumentWrites(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
) {
  return new Hono<SessionEnv>()
    .post(`${prefix}/documents`, uploadLimit, async (context) => {
      const access = resolve(context);
      const file = await sharedFile(context);
      const doc = await addDocument({ db, dataDir }, access.target, {
        name: file.name,
        mediaType: file.mediaType,
        bytes: file.bytes,
        source: "upload",
        addedBy: access.memberId,
      });
      return context.json(documentDetailSchema.parse(doc), 201);
    })
    .post(`${prefix}/documents/retry`, async (context) => {
      const access = resolve(context);
      const path = pathOf(context);
      // Hidden from this reader: as if it did not exist.
      await readDocument({ db, dataDir }, access.target, path, {
        viewer: access.viewer,
      });
      if (
        typeof access.target === "string" &&
        (await readNoteContent(dataDir, access.target, path)).header
          .added_by !== access.memberId
      )
        requireRight(db, context.var.userId, access.workspaceId, "workspace");
      retryReading({ db, dataDir }, access.target, path);
      return context.body(null, 202);
    })
    .post(
      `${prefix}/documents/title`,
      jsonBody(renameDocumentSchema),
      async (context) => {
        const access = resolve(context);
        const input = context.req.valid("json");
        const doc = await renameDocument(
          { db, dataDir },
          access.target,
          input.path,
          input.title,
          { viewer: access.viewer },
        );
        return context.json(documentDetailSchema.parse(doc));
      },
    )
    .post(
      `${prefix}/documents/notes`,
      jsonBody(addDocumentNoteSchema),
      async (context) => {
        const access = resolve(context);
        const doc = await noteDocument(
          { db, dataDir },
          access.target,
          pathOf(context),
          {
            body: context.req.valid("json").body,
            by: handleOf(db, context.var.userId),
          },
          { viewer: access.viewer },
        );
        return context.json(documentDetailSchema.parse(doc));
      },
    );
}

/** The Files tab of a workspace library and a personal agent's library (D-290). */
function mountDocuments(
  db: Database,
  dataDir: string,
  prefix: string,
  resolve: ResolveAccess,
  masker: Masker,
) {
  return new Hono<SessionEnv>()
    .route("/", mountDocumentReads(db, dataDir, prefix, resolve))
    .route("/", mountDocumentPeople(db, dataDir, prefix, resolve, masker))
    .route("/", mountDocumentWrites(db, dataDir, prefix, resolve))
    .route("/", documentTrashRoutes(db, dataDir, prefix, resolve));
}

export function libraryDocumentRoutes(
  db: Database,
  dataDir: string,
  masker: Masker,
) {
  const workspace = workspaceTarget(db);
  const personal = personalAgentTarget(db);
  const prefix = "/workspaces/:ws/library";
  const agentPrefix = "/agents/:id/library";
  return (
    new Hono<SessionEnv>()
      .route("/", confidenceRoutes(db, dataDir))
      .route("/", dossierRoutes(db, dataDir))
      .get(`${prefix}/discoveries`, async (context) => {
        const access = workspace(context);
        return context.json(await discoveries({ db, dataDir }, access));
      })
      // Costly and rare: from the workspace's settings, never from an agent (D-314).
      .post(`${prefix}/documents/retry-all`, async (context) => {
        const { workspaceId, viewer } = workspace(context);
        requireRight(db, context.var.userId, workspaceId, "workspace");
        const deps = { db, dataDir };
        const docs = await listDocuments(deps, workspaceId, { viewer });
        let count = 0;
        for (const doc of docs) {
          if (retryReading(deps, workspaceId, doc.path, true)) count++;
        }
        return context.json({ count }, 202);
      })
      .on(["GET", "POST"], `${prefix}/knowledge`, async (context) => {
        const { workspaceId, viewer, memberId } = workspace(context);
        const path =
          context.req.query("path") === undefined ? undefined : pathOf(context);
        return context.json(
          await knowledge(
            { db, dataDir },
            workspaceId,
            viewer,
            memberId,
            path,
            context.req.method === "POST",
          ),
        );
      })
      .route("/", mountDocuments(db, dataDir, prefix, workspace, masker))
      .route("/", mountDocuments(db, dataDir, agentPrefix, personal, masker))
  );
}
