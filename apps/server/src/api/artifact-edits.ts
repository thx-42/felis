import {
  type ArtifactSummary,
  artifactPathSchema,
  canvasNoteSchema,
  canvasPageIdSchema,
  canvasPagesSchema,
  canvasSchema,
} from "@felis/shared";
import { Hono } from "hono";
import { z } from "zod";
import { reachOf } from "../artifacts/access.ts";
import { getArtifact, readFile } from "../artifacts/artifact-store.ts";
import { applyEdits, editableProperties } from "../artifacts/design-dom.ts";
import { applyLayout } from "../artifacts/design-pages.ts";
import { applyStructures, layersOf } from "../artifacts/design-structure.ts";
import { publishVersion } from "../artifacts/publish.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  applyDesignEdit,
  designState,
  tokenChangeSchema,
  tweakChangeSchema,
} from "./artifact-design-edits.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** A value that stays one declaration: no way out of the style attribute. */
const valueSchema = z
  .string()
  .max(100)
  .regex(/^[^;{}<>"\\]*$/);

const editSchema = z.strictObject({
  id: z.number().int().min(0),
  style: z.partialRecord(z.enum(editableProperties), valueSchema).optional(),
  text: z.string().max(2000).optional(),
});

const elementIdSchema = z.number().int().min(0);
const parentIdSchema = z.number().int().min(-1);
const elementNameSchema = z.string().trim().min(1).max(60);

/** A pencil line: a path of moves, lines and curves, coloured by a token or a hex. */
const drawingSchema = z.strictObject({
  d: z
    .string()
    .max(20_000)
    .regex(/^[MLQ0-9 .-]+$/),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().min(0).max(20_000),
  h: z.number().min(0).max(20_000),
  stroke: z
    .string()
    .regex(/^(#[0-9a-fA-F]{3,8}|var\(--[a-zA-Z0-9-]{1,40}\)|currentColor)$/),
  width: z.number().min(0.5).max(64),
});

const structureSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("remove"), id: elementIdSchema }),
  z.strictObject({ op: z.literal("duplicate"), id: elementIdSchema }),
  z.strictObject({
    op: z.literal("hide"),
    id: elementIdSchema,
    hidden: z.boolean(),
  }),
  z.strictObject({
    op: z.literal("rename"),
    id: elementIdSchema,
    name: elementNameSchema,
  }),
  z.strictObject({
    op: z.literal("move"),
    id: elementIdSchema,
    parent: parentIdSchema,
    index: z.number().int().min(0),
  }),
  z.strictObject({
    op: z.literal("insert"),
    kind: z.enum(["text", "rect", "frame", "drawing"]),
    parent: parentIdSchema,
    index: z.number().int().min(0),
    name: elementNameSchema,
    text: z.string().max(2000).optional(),
    drawing: drawingSchema.optional(),
  }),
]);

/** The pages as they should be, and the boards that change page (D-271). */
const layoutSchema = z.strictObject({
  pages: canvasPagesSchema,
  moves: z
    .array(
      z.strictObject({ file: artifactPathSchema, page: canvasPageIdSchema }),
    )
    .max(60),
});

const changeSchema = z.union([
  z.strictObject({
    version: z.number().int().positive(),
    board: artifactPathSchema,
    edits: z.array(editSchema).min(1).max(50),
  }),
  z.strictObject({
    version: z.number().int().positive(),
    notes: z.array(canvasNoteSchema).max(100),
  }),
  z.strictObject({
    version: z.number().int().positive(),
    layout: layoutSchema,
  }),
  z.strictObject({
    version: z.number().int().positive(),
    board: artifactPathSchema,
    structure: structureSchema,
  }),
  // Several elements changed at once (a multiple selection): one version.
  z.strictObject({
    version: z.number().int().positive(),
    board: artifactPathSchema,
    structures: z.array(structureSchema).min(1).max(50),
  }),
  tokenChangeSchema,
  tweakChangeSchema,
]);

function designOf(db: Database, id: string, userId: string): ArtifactSummary {
  const found = getArtifact(db, id);
  if (!found || reachOf(db, found, userId) !== "manage") {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  if (found.kind !== "design") {
    throw new AppError("ARTIFACT_NOT_DESIGN", "artifacts:errors.notDesign");
  }
  return found;
}

/** The design a reader may at least look at; others learn nothing. */
function readableDesign(
  db: Database,
  id: string,
  userId: string,
): ArtifactSummary {
  const found = getArtifact(db, id);
  if (!found || reachOf(db, found, userId) === "none") {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  if (found.kind !== "design") {
    throw new AppError("ARTIFACT_NOT_DESIGN", "artifacts:errors.notDesign");
  }
  return found;
}

function source(db: Database, found: ArtifactSummary, path: string): string {
  const content = readFile(db, found.id, found.version, path);
  if (typeof content !== "string") {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return content;
}

type FileChange = Extract<
  z.infer<typeof changeSchema>,
  { edits: unknown } | { notes: unknown } | { layout: unknown }
>;

/** The one file a change rewrites: a board, or the canvas index. */
function rewritten(db: Database, found: ArtifactSummary, input: FileChange) {
  if ("board" in input) {
    const content = applyEdits(source(db, found, input.board), input.edits);
    return { path: input.board, content };
  }
  const canvas = canvasSchema.parse(
    JSON.parse(source(db, found, "canvas.json")),
  );
  const next =
    "notes" in input
      ? { ...canvas, notes: input.notes }
      : applyLayout(canvas, input.layout);
  return { path: "canvas.json", content: JSON.stringify(next, null, 2) };
}

/**
 * A human's own changes to a design (D-126): an element's look or text, the
 * notes on the canvas, or its pages. Each save is a version, as an agent's
 * would be.
 */
export function artifactEditRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/artifacts/:id/design", (context) => {
      const found = readableDesign(
        db,
        context.req.param("id"),
        context.var.userId,
      );
      return context.json(designState(db, found));
    })
    .post("/artifacts/:id/edits", jsonBody(changeSchema), (context) => {
      const userId = context.var.userId;
      const found = designOf(db, context.req.param("id"), userId);
      const input = context.req.valid("json");
      const author = requireMember(db, userId, found.workspaceId).id;
      if ("token" in input || "tweak" in input) {
        return context.json(applyDesignEdit(db, found, author, input));
      }
      if ("structure" in input || "structures" in input) {
        const content = applyStructures(
          source(db, found, input.board),
          "structure" in input ? [input.structure] : input.structures,
        );
        const artifact = publishVersion(db, found.id, {
          baseVersion: input.version,
          authorMemberId: author,
          files: [{ path: input.board, content }],
        });
        return context.json({ artifact, layers: layersOf(content) });
      }
      const artifact = publishVersion(db, found.id, {
        baseVersion: input.version,
        authorMemberId: author,
        files: [rewritten(db, found, input)],
      });
      return context.json({ artifact });
    });
}
