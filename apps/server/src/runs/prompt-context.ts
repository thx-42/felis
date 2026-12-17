import type { Locale } from "@felis/shared";
import type { ModelMessage } from "ai";

/** Formats a message timestamp in the workspace locale and timezone. */
export function formatStamp(
  date: Date,
  locale: Locale,
  timezone: string,
): string {
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  };
  try {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: "UTC",
    }).format(date);
  }
}

/**
 * Prepends dynamic per-run context to the latest user message before the run's
 * own steps so system instructions, tools, and past history stay cacheable.
 */
export function attachContext(
  messages: ModelMessage[],
  note: string | undefined,
): void {
  const trimmed = note?.trim();
  if (!trimmed) return;
  const block = `<felis-context>\n${trimmed}\n</felis-context>`;
  const last = messages.at(-1);
  if (last?.role === "user") {
    messages[messages.length - 1] =
      typeof last.content === "string"
        ? { role: "user", content: `${block}\n\n${last.content}` }
        : {
            role: "user",
            content: [{ type: "text", text: block }, ...last.content],
          };
    return;
  }
  messages.push({ role: "user", content: block });
}
