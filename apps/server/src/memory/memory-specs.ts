import {
  type Locale,
  memoryConfidenceSchema,
  memoryTextSchema,
  memoryTypeSchema,
} from "@felis/shared";
import { z } from "zod";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";

export const memoryToolNames = [
  "remember",
  "update_memory",
  "forget_memory",
  "search_memory",
];

const scope = z.enum(["shared", "own", "person"]);
/** An agent notes short: a human may write longer ones in the app. */
const shortText = memoryTextSchema.max(160);
const days = z.int().min(1).max(730);

export const memorySpecs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  const fields = {
    type: memoryTypeSchema.describe(say("runs:tools.memoryType")),
    confidence: memoryConfidenceSchema
      .optional()
      .describe(say("runs:tools.memoryConfidence")),
    expiresInDays: days.optional().describe(say("runs:tools.memoryDays")),
    pinned: z.boolean().optional().describe(say("runs:tools.memoryPinned")),
    platformOnly: z
      .boolean()
      .optional()
      .describe(say("runs:tools.memoryPlatformOnly")),
  };
  return {
    remember: {
      description: say("runs:tools.remember"),
      inputSchema: z.object({
        text: shortText.describe(say("runs:tools.memoryText")),
        scope: scope.describe(say("runs:tools.memoryScope")),
        ...fields,
      }),
    },
    update_memory: {
      description: say("runs:tools.updateMemory"),
      inputSchema: z.object({
        id: z.string().min(1).max(64),
        text: shortText.optional(),
        type: fields.type.optional(),
        confidence: fields.confidence,
        expiresInDays: fields.expiresInDays,
        pinned: fields.pinned,
        platformOnly: fields.platformOnly,
      }),
    },
    forget_memory: {
      description: say("runs:tools.forgetMemory"),
      inputSchema: z.object({ id: z.string().min(1).max(64) }),
    },
    search_memory: {
      description: say("runs:tools.searchMemory"),
      inputSchema: z.object({ query: z.string().trim().min(1).max(200) }),
    },
  };
});

export function memoryToolSpecs(locale: Locale) {
  return memorySpecs[locale];
}
