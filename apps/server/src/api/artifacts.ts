import {
  type ArtifactSummary,
  artifactFileSchema,
  artifactLimits,
  artifactVisibilitySchema,
  newDesignSchema,
  newMakingThreadSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { reachOf, readsAsMember } from "../artifacts/access.ts";
import { dropAppData } from "../artifacts/app/backend.ts";
import { listData } from "../artifacts/artifact-data.ts";
import {
  deleteArtifact,
  getArtifact,
  listArtifacts,
  listVersions,
  readFiles,
  renameArtifact,
  setVisibility,
} from "../artifacts/artifact-store.ts";
import { createBlankDesign } from "../artifacts/blank-design.ts";
import { artifactConversation } from "../artifacts/conversation.ts";
import { documentsAmong } from "../artifacts/documents.ts";
import {
  dropArtifactConversation,
  listMakingThreads,
  newMakingThread,
} from "../artifacts/making.ts";
import { publishVersion, restoreVersion } from "../artifacts/publish.ts";
import { signFiles } from "../artifacts/token.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { RunService } from "../runs/service.ts";
import { filesRoot } from "./artifact-files.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const changeSchema = z
  .strictObject({
    visibility: artifactVisibilitySchema.optional(),
    title: z.string().trim().min(1).max(artifactLimits.titleLength).optional(),
  })
  .refine((change) => change.visibility ?? change.title);
const restoreSchema = z.strictObject({
  version: z.number().int().positive(),
  /** The version the caller was looking at: refused if it moved since. */
  base: z.number().int().positive().optional(),
});
/** Files a human rewrote in the code editor, from the version they read. */
const rewriteSchema = z.strictObject({
  version: z.number().int().positive(),
  files: z.array(artifactFileSchema).min(1).max(artifactLimits.files),
});

/** The relative address a frame loads a version from, granted for a while. */
export function contentUrl(
  key: Buffer,
  artifact: ArtifactSummary,
  viewer: { userId: string } | { public: true },
  version = artifact.version,
): string {
  const token = signFiles(key, {
    artifactId: artifact.id,
    version,
    ...("public" in viewer
      ? { public: true as const }
      : { userId: viewer.userId }),
  });
  return `${filesRoot}/${token}/`;
}

/** The artifact, for a member who may manage it; others learn nothing. */
function managed(db: Database, context: Context<SessionEnv>): ArtifactSummary {
  const found = getArtifact(db, context.req.param("id") ?? "");
  if (!found || reachOf(db, found, context.var.userId) !== "manage") {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return found;
}

/** The artifact, for a member who may at least read it. */
function readable(db: Database, context: Context<SessionEnv>): ArtifactSummary {
  const found = getArtifact(db, context.req.param("id") ?? "");
  if (!found || !readsAsMember(reachOf(db, found, context.var.userId))) {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return found;
}

/** The version a query asks for, within the artifact's versions. */
function versionOf(context: Context<SessionEnv>, found: ArtifactSummary) {
  const asked = context.req.query("version");
  const version = asked === undefined ? found.version : Number(asked);
  if (!Number.isInteger(version) || version < 1 || version > found.version) {
    throw new AppError("NOT_FOUND", "artifacts:errors.versionNotFound", {
      params: { version: String(asked), current: found.version },
    });
  }
  return version;
}

/** From the page of artifacts: a conversation to make one in, a blank design. */
function creationRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .post(
      "/agents/:id/artifact-threads",
      jsonBody(newMakingThreadSchema),
      (context) => {
        const { title, workspaceId } = context.req.valid("json");
        const agentId = context.req.param("id");
        const { userId } = context.var;
        const made = newMakingThread(db, userId, agentId, title, workspaceId);
        return context.json(made, 201);
      },
    )
    .post("/threads/:id/designs", jsonBody(newDesignSchema), (context) => {
      const { userId } = context.var;
      const threadId = context.req.param("id");
      const { workspaceId } = threadWriter(db, userId, threadId);
      const artifact = createBlankDesign(db, {
        ...context.req.valid("json"),
        workspaceId,
        threadId,
        userId,
      });
      return context.json({ artifact }, 201);
    });
}

/** The creations this human may open, each with what its thumbnail loads. */
function listed(
  db: Database,
  key: Parameters<typeof contentUrl>[0],
  workspaceId: string,
  userId: string,
) {
  const reachable = listArtifacts(db, workspaceId).filter((found) =>
    readsAsMember(reachOf(db, found, userId)),
  );
  const documents = documentsAmong(db, reachable);
  return reachable.map((found) => ({
    ...found,
    document: documents.has(found.id),
    contentUrl: contentUrl(key, found, { userId }),
  }));
}

/** A version's code, read, and rewritten by hand. */
function codeRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/artifacts/:id/files", (context) => {
      const found = readable(db, context);
      const files = readFiles(db, found.id, versionOf(context, found));
      return context.json({ files });
    })
    .post("/artifacts/:id/files", jsonBody(rewriteSchema), (context) => {
      const found = managed(db, context);
      const { version, files } = context.req.valid("json");
      const artifact = publishVersion(db, found.id, {
        baseVersion: version,
        authorMemberId: requireMember(db, context.var.userId, found.workspaceId)
          .id,
        files,
      });
      return context.json({ artifact });
    });
}

/** Members' side: the list, a version to show, its code, sharing (D-121). */
export function artifactRoutes(
  db: Database,
  key: Buffer,
  dataDir: string,
  runs: RunService,
) {
  return new Hono<SessionEnv>()
    .route("/", creationRoutes(db))
    .route("/", codeRoutes(db))
    .get("/workspaces/:ws/artifacts", (context) => {
      const workspaceId = context.req.param("ws");
      requireMember(db, context.var.userId, workspaceId);
      const artifacts = listed(db, key, workspaceId, context.var.userId);
      const making = listMakingThreads(db, context.var.userId, workspaceId);
      return context.json({ artifacts, making });
    })
    .get("/artifacts/:id", (context) => {
      const found = readable(db, context);
      const version = versionOf(context, found);
      return context.json({
        artifact: found,
        version,
        versions: listVersions(db, found.id),
        mayEdit: reachOf(db, found, context.var.userId) === "manage",
        contentUrl: contentUrl(
          key,
          found,
          { userId: context.var.userId },
          version,
        ),
      });
    })
    .post("/artifacts/:id/conversation", (context) => {
      const found = readable(db, context);
      const { userId } = context.var;
      const threadId = artifactConversation(db, found, userId);
      return context.json({ threadId });
    })
    .get("/artifacts/:id/data", (context) => {
      const found = readable(db, context);
      return context.json({ rows: listData(db, found.id, context.var.userId) });
    })
    .patch("/artifacts/:id", jsonBody(changeSchema), (context) => {
      const found = managed(db, context);
      const { visibility, title } = context.req.valid("json");
      if (visibility) setVisibility(db, found.id, visibility);
      if (title) renameArtifact(db, found.id, title);
      return context.json({ artifact: getArtifact(db, found.id) });
    })
    .post("/artifacts/:id/restore", jsonBody(restoreSchema), (context) => {
      const found = managed(db, context);
      const { version, base } = context.req.valid("json");
      if (base !== undefined && base !== found.version) {
        throw new AppError("ARTIFACT_CONFLICT", "artifacts:errors.conflict", {
          params: { base, current: found.version },
        });
      }
      const artifact = restoreVersion(db, found.id, version, null);
      return context.json({ artifact });
    })
    .delete("/artifacts/:id", async (context) => {
      const { id, chatThreadId, workspaceId } = managed(db, context);
      deleteArtifact(db, id);
      await dropAppData(dataDir, id);
      const { userId } = context.var;
      const gone = { userId, workspaceId, threadId: chatThreadId };
      await dropArtifactConversation(db, runs, gone);
      return context.body(null, 204);
    });
}
