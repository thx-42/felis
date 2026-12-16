import { z } from "@felis/shared";

/** What a board says to the editor around it (D-126). */
export const boardMessageSchema = z.discriminatedUnion("kind", [
  z.object({
    felis: z.literal("design"),
    kind: z.literal("picked"),
    id: z.number().int().min(0).nullable(),
    /** Shift was held: the element joins or leaves the selection. */
    add: z.boolean().optional(),
    tag: z.string().max(40).optional(),
    group: z.string().max(120).nullable().optional(),
    text: z.string().max(2000).nullable().optional(),
    look: z.record(z.string(), z.string().max(200)).optional(),
  }),
  z.object({
    felis: z.literal("design"),
    kind: z.literal("text"),
    id: z.number().int().min(0).nullable(),
    text: z.string().max(2000).optional(),
  }),
  z.object({
    felis: z.literal("design"),
    kind: z.literal("box"),
    /** Around the picked elements, in the board's own pixels. */
    box: z
      .object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
      .nullable(),
  }),
  z.object({
    felis: z.literal("design"),
    kind: z.literal("styles"),
    counts: z.record(z.string(), z.number().int().min(0)),
  }),
  z.object({
    felis: z.literal("design"),
    kind: z.literal("png"),
    request: z.number().int(),
    /** The board drawn as a PNG data URL, or null when it could not be. */
    png: z.string().startsWith("data:image/png;base64,").nullable(),
  }),
  z.object({
    felis: z.literal("design"),
    kind: z.literal("timeline"),
    count: z.number().int().min(0),
    duration: z.number().min(0).max(60000),
  }),
  z.object({
    felis: z.literal("design"),
    kind: z.literal("time"),
    t: z.number().min(0),
    playing: z.boolean(),
  }),
]);
export type BoardMessage = z.infer<typeof boardMessageSchema>;

/** An element a human picked on a board. */
export type Picked = {
  board: string;
  id: number;
  tag: string;
  group: string | null;
  text: string | null;
  look: Record<string, string>;
};

/** What the editor says to a board: where the pointer is, what to show. */
export type ToBoard =
  | { kind: "hoverAt"; x: number | null; y: number | null }
  | { kind: "pickAt"; x: number; y: number; add: boolean }
  | { kind: "editAt"; x: number; y: number }
  | { kind: "pickId"; id: number; add: boolean }
  | { kind: "select"; ids: number[]; group: string | null }
  | { kind: "style"; id: number; property: string; value: string }
  | { kind: "png"; request: number; scale: 1 | 2 }
  | { kind: "play"; loop: boolean }
  | { kind: "pause" }
  | { kind: "seek"; t: number };

export function tellBoard(frame: Window | undefined, message: ToBoard) {
  frame?.postMessage({ felis: "design", ...message }, "*");
}
