import { z } from "zod";

const forbiddenPathCharacters = /[\\:*?"<>|#^[\]]/;

/**
 * A note path relative to the library folder, without the `.md` suffix.
 * Slash-separated folders, no traversal, no Obsidian-reserved characters.
 */
export const notePathSchema = z
  .string()
  .min(1)
  .max(807)
  .superRefine((value, context) => {
    const segments = value.split("/");
    if (segments.length > 8) {
      context.addIssue({
        code: "custom",
        message: "a note path has at most 8 folders",
      });
      return;
    }
    for (const [index, segment] of segments.entries()) {
      if (segment.length < 1 || segment.length > 100) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "each folder name has 1 to 100 characters",
        });
      } else if (segment === "." || segment === "..") {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "a folder name cannot be . or ..",
        });
      } else if (segment.startsWith(".")) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "a folder name cannot start with a dot",
        });
      } else if (segment.trim() !== segment) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "a folder name cannot start or end with a space",
        });
      } else if (forbiddenPathCharacters.test(segment)) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "a folder name cannot contain the reserved characters",
        });
      }
    }
  });

export const noteTitleSchema = z.string().min(1).max(100);

export const noteSummarySchema = z.object({
  path: notePathSchema,
  title: noteTitleSchema,
  updatedAt: z.iso.datetime(),
  modifiedBy: z.string().nullable(),
});

export const noteLinkSchema = z.object({
  target: z.string().min(1),
  path: notePathSchema.nullable(),
});

export const noteSchema = noteSummarySchema.extend({
  body: z.string().max(200_000),
  backlinks: z.array(noteSummarySchema),
  links: z.array(noteLinkSchema),
});

export const librarySearchHitSchema = z.object({
  path: notePathSchema,
  title: noteTitleSchema,
  snippet: z.string(),
});

export const libraryNodeKinds = [
  "note",
  "document",
  "person",
  "group",
] as const;
export const libraryNodeKindSchema = z.enum(libraryNodeKinds);
export type LibraryNodeKind = z.infer<typeof libraryNodeKindSchema>;

export const libraryGraphSchema = z.object({
  nodes: z.array(
    z.object({
      /** The title for a note or a document; `person:<cardId>` for a card; `group:<type>` for a category group. */
      id: z.string().min(1).max(200),
      path: notePathSchema.nullable(),
      title: z.string().max(200),
      kind: libraryNodeKindSchema,
      count: z.number().int().positive().optional(),
    }),
  ),
  edges: z.array(
    z.object({
      from: z.string().min(1).max(200),
      to: z.string().min(1).max(200),
    }),
  ),
});

export type NoteSummary = z.infer<typeof noteSummarySchema>;
export type NoteLink = z.infer<typeof noteLinkSchema>;
export type Note = z.infer<typeof noteSchema>;
export type LibrarySearchHit = z.infer<typeof librarySearchHitSchema>;
export type LibraryGraph = z.infer<typeof libraryGraphSchema>;
