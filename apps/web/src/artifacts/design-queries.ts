import {
  type Canvas,
  canvasSchema,
  designTokenSchema,
  tweakSchema,
  z,
} from "@felis/shared";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const commentSchema = z.object({
  id: z.string(),
  board: z.string(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  element: z.number().nullable(),
  groupName: z.string().nullable(),
  scope: z.enum(["all", "one"]).nullable(),
  text: z.string(),
  version: z.number(),
  settled: z.boolean(),
  createdAt: z.number(),
});
export type DesignComment = z.infer<typeof commentSchema>;

/** A design's index, read from its own files like its boards. */
export function useCanvas(contentUrl: string) {
  return useQuery({
    queryKey: ["canvas", contentUrl],
    // A new version keeps the canvas, and what is picked on it, on screen.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Canvas> => {
      const response = await fetch(`${contentUrl}canvas.json`);
      if (!response.ok) throw new Error(`canvas.json: ${response.status}`);
      return canvasSchema.parse(await response.json());
    },
  });
}

const path = (id: string) =>
  `/api/artifacts/${encodeURIComponent(id)}/comments`;

export function useComments(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["artifact-comments", id],
    enabled,
    queryFn: () =>
      api(path(id), z.object({ comments: z.array(commentSchema) })),
  });
}

/** A point of a board, the whole board, or an element (D-126). */
export type NewComment = {
  board: string;
  boardTitle: string;
  x?: number;
  y?: number;
  element?: { id: number; scope: "all" | "one" };
  text: string;
  /** The page open, where the agent puts new boards (D-271). */
  page?: string;
};

export function useAddComment(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (comment: NewComment) =>
      api(path(id), z.object({ id: z.string() }), { body: comment }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["artifact-comments", id] }),
  });
}

export const layerSchema = z.object({
  id: z.number().int(),
  tag: z.string(),
  name: z.string(),
  hidden: z.boolean(),
  parent: z.number().int().nullable(),
});
export type Layer = z.infer<typeof layerSchema>;

const designSchema = z.object({
  layers: z.record(z.string(), z.array(layerSchema)),
  tokens: z.array(designTokenSchema),
  tweaks: z.array(tweakSchema),
  values: z.record(z.string(), z.string()),
});
export type DesignState = z.infer<typeof designSchema>;

/** What the panel reads of a design: layers, tokens, settings and their values. */
export function useDesign(
  id: string,
  version: number | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["artifact-design", id, version ?? "latest"],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () =>
      api(`/api/artifacts/${encodeURIComponent(id)}/design`, designSchema),
  });
}
