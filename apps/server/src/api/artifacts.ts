import {
  type ArtifactSummary,
  artifactLimits,
  artifactVisibilitySchema,
  newDesignSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { reachOf, readsAsMember } from "../artifacts/access.ts";
import { dropAppData } from "../artifacts/app/backend.ts";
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
import { restoreVersion } from "../artifacts/publish.ts";
import { signFiles } from "../artifacts/token.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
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

/** The relative address a frame loads a version from, granted for a while. */
export function contentUrl(
  key: Buffer,
  artifact: ArtifactSummary,
  version = artifact.version,
  audience: "member" | "public" = "member",
): string {
  const token = signFiles(key, {
    artifactId: artifact.id,
    version,
    ...(audience === "public" && { public: true }),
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

/** Members' side: the list, a version to show, its code, sharing (D-121). */
export function artifactRoutes(db: Database, key: Buffer, dataDir: string) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/artifacts", (context) => {
      const workspaceId = context.req.param("ws");
      requireMember(db, context.var.userId, workspaceId);
      const artifacts = listArtifacts(db, workspaceId)
        .filter((found) =>
          readsAsMember(reachOf(db, found, context.var.userId)),
        )
        .map((found) => ({ ...found, contentUrl: contentUrl(key, found) }));
      return context.json({ artifacts });
    })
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
    })
    .get("/artifacts/:id", (context) => {
      const found = readable(db, context);
      const version = versionOf(context, found);
      return context.json({
        artifact: found,
        version,
        versions: listVersions(db, found.id),
        contentUrl: contentUrl(key, found, version),
      });
    })
    .get("/artifacts/:id/files", (context) => {
      const found = readable(db, context);
      const files = readFiles(db, found.id, versionOf(context, found));
      return context.json({ files });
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
      const { id } = managed(db, context);
      deleteArtifact(db, id);
      await dropAppData(dataDir, id);
      return context.body(null, 204);
    });
}
