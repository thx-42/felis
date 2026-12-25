import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import {
  a2uiMessages,
  defaultLocale,
  type Locale,
  type UiCard,
  type UiProblem,
  uiCardSchema,
  uiComponentSchema,
  uiProblems,
} from "@felis/shared";
import { z } from "zod";
import { perLocale, translate } from "../i18n/i18n.ts";

function buildInput(locale: Locale) {
  return z.object({
    title: z.string().min(1).max(120).optional(),
    components: z
      .array(uiComponentSchema)
      .min(1)
      .max(100)
      .describe(translate(locale, "runs:tools.uiComponents")),
    data: z
      .record(z.string(), z.unknown())
      .optional()
      .describe(translate(locale, "runs:tools.uiData")),
  });
}

/** The `show_ui` input with its descriptions, in the model's language. */
export const showUiInputs = perLocale(buildInput);

/** Beyond this, an interface is too big to keep in a message. */
const uiMaxBytes = 64_000;

/** Why a `show_ui` call was refused: a detail from a validator, its size, or the rules it breaks. */
export type UiRefusal =
  | { problem: string }
  | { tooLarge: true }
  | { broken: UiProblem[] };

export type ShownUi = { card: UiCard } | UiRefusal;

/** Why the browser's A2UI renderer would reject this card, if it would. */
function rendererProblem(card: UiCard): string | undefined {
  const processor = new MessageProcessor([basicCatalog], async () => undefined);
  try {
    const surface = { surfaceId: "check", catalogId: basicCatalog.id };
    processor.processMessages(a2uiMessages(card, surface));
    return undefined;
  } catch (error) {
    // The reason goes back to the model, which can then fix its call.
    return error instanceof Error ? error.message : String(error);
  } finally {
    processor.dispose();
  }
}

/**
 * A `show_ui` call as a card the browser can draw, or what is wrong in it.
 * `check`: a card that breaks a design rule is refused too.
 */
export function shownUi(input: unknown, check = true): ShownUi {
  // Descriptions do not change validation: any locale's schema will do.
  const parsed = showUiInputs[defaultLocale].safeParse(input);
  if (!parsed.success) return { problem: z.prettifyError(parsed.error) };
  const card = uiCardSchema.safeParse({
    kind: "ui",
    ...parsed.data,
    data: parsed.data.data ?? {},
  });
  if (!card.success) return { problem: z.prettifyError(card.error) };
  if (JSON.stringify(card.data).length > uiMaxBytes) {
    return { tooLarge: true };
  }
  const problem = rendererProblem(card.data);
  if (problem !== undefined) return { problem };
  const broken = check ? uiProblems(card.data) : [];
  return broken.length === 0 ? { card: card.data } : { broken };
}

/** A broken rule, said to the model with what to change. */
function brokenText(found: UiProblem, locale: Locale): string {
  if (found.rule === "narrow")
    return translate(locale, "runs:uiRules.narrow", { count: found.count });
  if (found.rule === "real")
    return translate(locale, "runs:uiRules.real", { label: found.label });
  if (found.rule === "few")
    return translate(locale, `runs:uiRules.${found.kind}`, {
      count: found.count,
    });
  return found.kind === "vague"
    ? translate(locale, "runs:uiRules.vague", { label: found.label })
    : translate(locale, "runs:uiRules.several", { count: found.count });
}

function refusalReason(refusal: UiRefusal, locale: Locale): string {
  if ("problem" in refusal) return refusal.problem.slice(0, 2000);
  if ("tooLarge" in refusal) return translate(locale, "runs:tools.uiTooLarge");
  return refusal.broken.map((one) => `- ${brokenText(one, locale)}`).join("\n");
}

export function uiRefused(refusal: UiRefusal, locale: Locale): string {
  return translate(locale, "runs:tools.uiRefused", {
    problem: refusalReason(refusal, locale),
  });
}
