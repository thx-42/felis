import type { Locale } from "@felis/shared";
import type { ModelMessage } from "ai";
import { translate } from "../i18n/i18n.ts";

/**
 * The last picture the agent took of its screen. Only that one is sent, and it
 * is not journaled: a resumed run takes another.
 */
export type Screen = {
  imagesRefused?: boolean;
  latest?: { mimeType: string; data: string } | undefined;
};

/**
 * Shows the picture after the results. It goes in a user message: several
 * providers read a tool's result as text only.
 */
export function withScreen<Prompt extends { messages: ModelMessage[] }>(
  prompt: Prompt,
  screen: Screen,
  locale: Locale,
): Prompt {
  if (!screen.latest) return prompt;
  const picture: ModelMessage = {
    role: "user",
    content: [
      { type: "text", text: translate(locale, "runs:screen.picture") },
      {
        type: "file",
        data: screen.latest.data,
        mediaType: screen.latest.mimeType,
      },
    ],
  };
  return { ...prompt, messages: [...prompt.messages, picture] };
}
