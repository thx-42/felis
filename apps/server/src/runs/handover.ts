import { type Card, defaultLocale, type Locale } from "@felis/shared";
import { z } from "zod";
import { perLocale, translate } from "../i18n/i18n.ts";
import { authorize } from "../permissions/authorize.ts";

export const handoverToolName = "request_handover";

function handoverInputFor(locale: Locale) {
  return z.object({
    reason: z
      .string()
      .min(1)
      .max(500)
      .describe(translate(locale, "runs:tools.handoverReason")),
    url: z
      .url()
      .max(2000)
      .optional()
      .describe(translate(locale, "runs:tools.handoverUrl")),
    title: z
      .string()
      .min(1)
      .max(300)
      .optional()
      .describe(translate(locale, "runs:tools.handoverTitle")),
  });
}

const specsByLocale = perLocale((locale: Locale) => ({
  [handoverToolName]: {
    description: translate(locale, "runs:tools.requestHandover"),
    inputSchema: handoverInputFor(locale),
  },
}));

/** Offered with the computer tools: there is a screen to hand over. */
export function handoverSpecs(locale: Locale) {
  return specsByLocale[locale];
}

const handoverInput = handoverInputFor(defaultLocale);

/** Calls that pause the run until a human answers. */
export function asksHuman(toolName: string): boolean {
  return toolName === "ask_user" || toolName === handoverToolName;
}

/**
 * What the run shows while it waits for the human to take the computer over,
 * once authorized; undefined when the call is malformed or refused.
 */
export function handoverAsk(
  memberId: string,
  input: unknown,
): { question: string; card: Card } | undefined {
  const parsed = handoverInput.safeParse(input);
  if (!parsed.success) return undefined;
  const verdict = authorize({
    actorMemberId: memberId,
    targetMemberId: memberId,
    action: "user.ask",
  });
  if (verdict !== "allow") return undefined;
  const { reason, url, title } = parsed.data;
  return {
    question: reason,
    card: {
      kind: "handover",
      reason,
      ...(url !== undefined && { url }),
      ...(title !== undefined && { title }),
    },
  };
}
