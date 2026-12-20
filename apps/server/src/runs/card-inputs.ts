import {
  agentTaglineSchema,
  agentTitleSchema,
  appearanceChangeSchema,
  defaultLocale,
  effortSchema,
  handleSchema,
  htmlMaxLength,
  idleReviewModeSchema,
  type Locale,
  placeSchema,
} from "@felis/shared";
import { z } from "zod";
import { translate } from "../i18n/i18n.ts";

function buildLookInput(locale: Locale) {
  const { hue, accent } = appearanceChangeSchema.shape;
  return z
    .object({
      ...appearanceChangeSchema.shape,
      hue: hue.describe(translate(locale, "runs:tools.lookHue")),
      accent: accent.describe(translate(locale, "runs:tools.lookAccent")),
    })
    .describe(translate(locale, "runs:tools.look"));
}

export function buildAskInput(locale: Locale, withLooks = true) {
  return z.object({
    question: z.string().min(1).max(500),
    options: z.array(z.string().min(1).max(80)).min(1).max(20),
    details: z
      .array(z.string().max(200))
      .max(20)
      .optional()
      .describe(translate(locale, "runs:tools.details")),
    multiple: z.boolean().describe(translate(locale, "runs:tools.multiple")),
    ...(withLooks && {
      appearance: buildLookInput(locale).optional(),
      looks: z
        .array(buildLookInput(locale))
        .max(12)
        .optional()
        .describe(translate(locale, "runs:tools.looks")),
    }),
  });
}

export function buildProposeInput(locale: Locale) {
  return z.object({
    name: z.string().min(1).max(64),
    handle: handleSchema.describe(
      translate(locale, "runs:tools.proposeHandle"),
    ),
    title: agentTitleSchema
      .optional()
      .describe(translate(locale, "runs:tools.proposeTitle")),
    description: agentTaglineSchema.describe(
      translate(locale, "runs:tools.profileDescription"),
    ),
    instructions: z
      .string()
      .max(20000)
      .describe(translate(locale, "runs:tools.proposeInstructions")),
    appearance: buildLookInput(locale).optional(),
  });
}

export function buildProposeAgentInput(locale: Locale) {
  const say = (key: "instructions" | "access" | "computer" | "model") =>
    translate(locale, `runs:tools.proposeAgent.${key}`);
  return z.object({
    handle: handleSchema.describe(
      translate(locale, "runs:tools.proposeHandle"),
    ),
    name: z.string().min(1).max(64),
    title: agentTitleSchema
      .optional()
      .describe(translate(locale, "runs:tools.proposeTitle")),
    description: agentTaglineSchema.describe(
      translate(locale, "runs:tools.profileDescription"),
    ),
    instructions: z.string().max(20000).describe(say("instructions")),
    appearance: buildLookInput(locale).optional(),
    provider: z.string().min(1).optional().describe(say("model")),
    model: z.string().min(1).optional(),
    effort: effortSchema.optional(),
    computer: z.boolean().describe(say("computer")),
    access: z.enum(["ask", "full"]).describe(say("access")),
    reason: z.string().max(280).optional(),
  });
}

export function buildProposeIdleReviewInput(locale: Locale) {
  return z.object({
    mode: idleReviewModeSchema.describe(
      translate(locale, "runs:tools.proposeIdleReviewMode"),
    ),
    reason: z.string().trim().max(240).optional(),
  });
}

export function buildAskUserInput(locale: Locale) {
  return z.object({
    question: z.string().min(1).max(500),
    options: z
      .array(z.string().min(1).max(80))
      .max(20)
      .optional()
      .describe(translate(locale, "runs:tools.askOptions")),
    details: z
      .array(z.string().max(200))
      .max(20)
      .optional()
      .describe(translate(locale, "runs:tools.details")),
    multiple: z.boolean().optional(),
  });
}

/** Validation only: the descriptions do not change what is accepted. */
export const askUserInput = buildAskUserInput(defaultLocale);

export function buildShowHtmlInput(locale: Locale) {
  return z.object({
    title: z.string().min(1).max(120).optional(),
    summary: z
      .string()
      .min(1)
      .max(240)
      .optional()
      .describe(translate(locale, "runs:tools.showHtmlSummary")),
    html: z
      .string()
      .min(1)
      .max(htmlMaxLength)
      .describe(translate(locale, "runs:tools.showHtmlBody")),
  });
}

export function buildShowPlaceInput(locale: Locale) {
  return z.object({
    place: placeSchema.describe(translate(locale, "runs:tools.showPlacePlace")),
  });
}

export function buildProposeWorkspaceInput(locale: Locale) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .describe(translate(locale, "runs:tools.proposeWorkspaceName")),
    reason: z
      .string()
      .max(280)
      .optional()
      .describe(translate(locale, "runs:tools.proposeWorkspaceReason")),
  });
}
