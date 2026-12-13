import { z } from "zod";
import { projectPreviewSchema } from "./project.ts";

/** What the computer answers when asked to start a project's editor. */
export const editorStartResult = z.object({
  port: z.number().int().positive().optional(),
  /** Folder mode: where /workspace really is on that computer. */
  root: z.string().optional(),
  /** Folder mode: the editor is being downloaded. */
  installing: z
    .object({
      done: z.number().nonnegative(),
      total: z.number().nonnegative(),
    })
    .optional(),
});

/**
 * The editor: ready (its entry address, and in folder mode where /workspace
 * really is) or still being downloaded on the person's Mac.
 */
export const projectEditorSchema = z.union([
  projectPreviewSchema.extend({ root: z.string().optional() }),
  z.object({
    installing: z.object({
      done: z.number().nonnegative(),
      total: z.number().nonnegative(),
    }),
  }),
]);

export type ProjectEditor = z.infer<typeof projectEditorSchema>;
