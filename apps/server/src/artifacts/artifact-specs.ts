import {
  type ArtifactFile,
  artifactFileSchema,
  artifactKindSchema,
  artifactLimits,
  artifactPathSchema,
  type Locale,
} from "@felis/shared";
import { z } from "zod";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";

/** `edit_artifact`: targeted replacements on the version it names. */
function editSpec(
  say: (key: TextKey) => string,
  title: z.ZodString,
  files: z.ZodType<ArtifactFile[]>,
  artifact: z.ZodString,
) {
  return {
    description: say("artifacts:model.edit"),
    inputSchema: z.object({
      artifact,
      base_version: z
        .number()
        .int()
        .positive()
        .describe(say("artifacts:model.baseVersion")),
      edits: z
        .array(
          z.object({
            path: artifactPathSchema,
            old_text: z.string().min(1),
            new_text: z.string(),
          }),
        )
        .max(64)
        .optional()
        .describe(say("artifacts:model.edits")),
      files: files.optional(),
      remove: z
        .array(artifactPathSchema)
        .max(artifactLimits.files)
        .optional()
        .describe(say("artifacts:model.remove")),
      title: title.optional(),
    }),
  };
}

/** The artifact tools, described in the model's language (D-121). */
export const artifactSpecs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  const title = z
    .string()
    .trim()
    .min(1)
    .max(artifactLimits.titleLength)
    .describe(say("artifacts:model.title"));
  const files = z
    .array(artifactFileSchema)
    .min(1)
    .max(artifactLimits.files)
    .describe(say("artifacts:model.files"));
  const artifact = z.string().min(1).describe(say("artifacts:model.which"));
  return {
    begin_artifact: {
      description: say("artifacts:model.begin"),
      inputSchema: z.object({
        title,
        kind: artifactKindSchema
          .default("app")
          .describe(say("artifacts:model.kind")),
        announce: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .optional()
          .describe(say("artifacts:model.announce")),
      }),
    },
    create_artifact: {
      description: say("artifacts:model.create"),
      inputSchema: z.object({
        title,
        kind: artifactKindSchema
          .default("app")
          .describe(say("artifacts:model.kind")),
        files,
        my_page: z.boolean().optional().describe(say("artifacts:model.myPage")),
      }),
    },
    edit_artifact: editSpec(say, title, files, artifact),
    read_artifact: {
      description: say("artifacts:model.read"),
      inputSchema: z.object({
        artifact,
        path: artifactPathSchema
          .optional()
          .describe(say("artifacts:model.readPath")),
      }),
    },
    list_artifacts: {
      description: say("artifacts:model.list"),
      inputSchema: z.object({}),
    },
  };
});

export function artifactToolSpecs(locale: Locale) {
  return artifactSpecs[locale];
}
