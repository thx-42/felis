import { z } from "zod";
import { lineSchema } from "./text.ts";

export const artifactKinds = ["app", "design"] as const;
export const artifactKindSchema = z.enum(artifactKinds);
export type ArtifactKind = z.infer<typeof artifactKindSchema>;

/** `room`: those who see the room it was made in (D-230). */
export const artifactVisibilities = [
  "private",
  "room",
  "workspace",
  "public",
] as const;
export const artifactVisibilitySchema = z.enum(artifactVisibilities);
export type ArtifactVisibility = z.infer<typeof artifactVisibilitySchema>;

/** Limits of one version (D-119). */
export const artifactLimits = {
  files: 100,
  bytes: 2_000_000,
  titleLength: 120,
} as const;

/** The text files an artifact may hold, by extension. */
export const artifactTypes: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  // Sources, compiled before they are served (D-234, D-235).
  ts: "text/plain; charset=utf-8",
  tsx: "text/plain; charset=utf-8",
  jsx: "text/plain; charset=utf-8",
  sql: "text/plain; charset=utf-8",
};

const segment = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;

/** A file path inside an artifact: `index.html`, `js/app.js`; no traversal. */
export const artifactPathSchema = z
  .string()
  .min(1)
  .max(300)
  .refine(
    (path) => path.split("/").every((part) => segment.test(part)),
    "each part of a path has letters, digits, _ . - and starts with a letter, digit or _",
  )
  .refine((path) => path.split("/").length <= 6, "at most 6 folders deep")
  .refine(
    (path) => Object.hasOwn(artifactTypes, path.split(".").pop() ?? ""),
    `the extension is one of ${Object.keys(artifactTypes).join(", ")}`,
  );

export const artifactFileSchema = z.object({
  path: artifactPathSchema,
  content: z.string(),
});
export type ArtifactFile = z.infer<typeof artifactFileSchema>;

export const canvasPageIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);

export const canvasNoteSchema = z.object({
  id: z.string().min(1).max(40),
  x: z.number(),
  y: z.number(),
  text: z.string().max(1000),
  /** Without it, or on a page that is not there: the first one (D-271). */
  page: canvasPageIdSchema.optional(),
});
export type CanvasNote = z.infer<typeof canvasNoteSchema>;

/** A design token: one variable of `tokens.css`, named for the human (D-135). */
export const designTokenSchema = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(["color", "length", "font", "number"]),
  value: z.string(),
});
export type DesignToken = z.infer<typeof designTokenSchema>;

const tweakName = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const tweakVar = z.string().regex(/^--[a-z][a-z0-9-]{0,39}$/);
const tweakLabel = z.string().min(1).max(60);

/** A setting a design exposes in the panel, tied to one variable (D-135). */
export const tweakSchema = z.discriminatedUnion("type", [
  z.object({
    name: tweakName,
    label: tweakLabel,
    type: z.literal("color"),
    var: tweakVar,
  }),
  z.object({
    name: tweakName,
    label: tweakLabel,
    type: z.literal("range"),
    var: tweakVar,
    min: z.number(),
    max: z.number(),
    // Models often leave it out; a refused canvas.json means rewriting every file.
    step: z.number().positive().default(1),
    unit: z.string().max(4).optional(),
  }),
  z.object({
    name: tweakName,
    label: tweakLabel,
    type: z.literal("enum"),
    var: tweakVar,
    options: z
      .array(
        z.object({
          label: z.string().max(40),
          value: z.string().max(80),
        }),
      )
      .min(2)
      .max(8),
  }),
  z.object({
    name: tweakName,
    label: tweakLabel,
    type: z.literal("toggle"),
    var: tweakVar,
    on: z.string().max(80),
    off: z.string().max(80),
  }),
]);
export type Tweak = z.infer<typeof tweakSchema>;

/** A page of a design: its own canvas, as in Figma (D-271). */
export const canvasPageSchema = z.object({
  id: canvasPageIdSchema,
  name: z.string().trim().min(1).max(60),
});
export type CanvasPage = z.infer<typeof canvasPageSchema>;

export const canvasPagesSchema = z
  .array(canvasPageSchema)
  .min(1)
  .max(40)
  .refine(
    (pages) => new Set(pages.map((page) => page.id)).size === pages.length,
    "page ids are unique",
  );

/** A design's index: where each board sits on the canvas (D-123). */
export const canvasSchema = z.object({
  boards: z
    .array(
      z.object({
        file: artifactPathSchema,
        title: z.string().min(1).max(120),
        x: z.number(),
        y: z.number(),
        w: z.number().min(40).max(8000),
        h: z.number().min(40).max(8000),
        page: canvasPageIdSchema.optional(),
        /** A web page: full screen, it takes the screen's width (D-272). */
        expand: z.literal("fill").optional(),
      }),
    )
    .min(1)
    .max(60),
  /** Without them, the design is a single implicit page (D-271). */
  pages: canvasPagesSchema.optional(),
  /** Notes humans pin on the canvas, beside the boards (D-126). */
  notes: z.array(canvasNoteSchema).max(100).optional(),
  /** Settings humans may try, each tied to a variable of `tokens.css` (D-135). */
  tweaks: z.array(tweakSchema).max(20).optional(),
});
export type Canvas = z.infer<typeof canvasSchema>;

/**
 * The page a board is on: the first one when it names none, or one that is not
 * there. Undefined for a design without pages.
 */
export function boardPage(
  canvas: Canvas,
  board: Canvas["boards"][number],
): string | undefined {
  const pages = canvas.pages ?? [];
  return (pages.find((page) => page.id === board.page) ?? pages[0])?.id;
}

/**
 * What the conversation shows of a call that published an artifact: the
 * call's display text, as JSON (D-121).
 */
export const artifactShownSchema = z.object({
  artifactId: z.string(),
  slug: z.string(),
  title: z.string(),
  kind: artifactKindSchema,
  version: z.number().int().positive(),
});
export type ArtifactShown = z.infer<typeof artifactShownSchema>;

/** The tools that publish an artifact version. */
export const artifactPublishTools = ["create_artifact", "edit_artifact"];

/** An artifact as lists and panels show it. */
export const artifactSummarySchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  slug: z.string(),
  kind: artifactKindSchema,
  title: z.string(),
  visibility: artifactVisibilitySchema,
  version: z.number().int().positive(),
  authorMemberId: z.string().nullable(),
  threadId: z.string().nullable(),
  /** Its own conversation, once opened (D-245); `threadId` is where it was born. */
  chatThreadId: z.string().nullable(),
  roomId: z.string().nullable(),
  ownerUserId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ArtifactSummary = z.infer<typeof artifactSummarySchema>;

/** A conversation the reader opened to make an artifact in (D-241). */
export const makingThreadSchema = z.object({
  threadId: z.string(),
  title: z.string(),
  agentMemberId: z.string().nullable(),
  /** The agent is at work there right now. */
  working: z.boolean(),
});
export type MakingThread = z.infer<typeof makingThreadSchema>;

/**
 * The workspace's artifacts, each with what its thumbnail loads, and the
 * conversations they are made in, with or without an artifact yet.
 */
export const artifactListSchema = z.object({
  artifacts: z.array(
    artifactSummarySchema.extend({
      contentUrl: z.string(),
      /** A design made of sheets of paper. */
      document: z.boolean(),
    }),
  ),
  making: z.array(makingThreadSchema),
});
export type ListedArtifact = z.infer<
  typeof artifactListSchema
>["artifacts"][number];

/** The boards a human may start an empty design on, in pixels (D-236). */
export const boardFormats = {
  desktop: { w: 1440, h: 900 },
  phone: { w: 390, h: 844 },
  page: { w: 794, h: 1123 },
  square: { w: 1080, h: 1080 },
} as const;
export const boardFormatSchema = z.enum(["desktop", "phone", "page", "square"]);
export type BoardFormat = z.infer<typeof boardFormatSchema>;

/** Null when the reader has no way into it. */
export const artifactConversationSchema = z.object({
  threadId: z.string().nullable(),
});

export const newMakingThreadSchema = z.strictObject({
  title: lineSchema(1, artifactLimits.titleLength),
  /** Where it is made; the agent's home when not said. */
  workspaceId: z.string().min(1).optional(),
});

export const newDesignSchema = z.strictObject({
  title: z.string().trim().min(1).max(artifactLimits.titleLength),
  format: boardFormatSchema,
});

/** Figures an agent's page shows, computed from its real work. */
export const agentPageStatsSchema = z.object({
  tasksDoneThisMonth: z.number().int().nonnegative(),
  tasksInProgress: z.number().int().nonnegative(),
  answersThisMonth: z.number().int().nonnegative(),
});
export type AgentPageStats = z.infer<typeof agentPageStatsSchema>;

/** The page an agent draws and keeps up to date; `artifactId` null without access. */
export const agentPageSchema = z.object({
  artifactId: z.string().nullable(),
  title: z.string(),
  stats: agentPageStatsSchema,
});
export type AgentPage = z.infer<typeof agentPageSchema>;
