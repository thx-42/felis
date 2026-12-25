import type { activitySchema, z } from "@felis/shared";
import type { TFunction } from "i18next";
import { topicSummary } from "./topic-summary.ts";

export type News = z.infer<typeof activitySchema>;

/** Activity arrives newest first: the latest entry of each thread. */
export function latestByThread(entries: News): News {
  const seen = new Set<string>();
  return entries.filter(({ threadId }) => {
    if (seen.has(threadId)) return false;
    seen.add(threadId);
    return true;
  });
}

/** What came of a thread today, in one line: what was made, then what was said. */
export function summarize(
  entries: News,
  item: News[number],
  sentences: Intl.Segmenter,
  t: TFunction<"dms">,
): string {
  const topic = entries.filter(({ threadId }) => threadId === item.threadId);
  const actions = [...new Set(topic.flatMap((entry) => entry.actions ?? []))]
    .slice(0, 2)
    .map((action) => t(`actions.${action}`));
  return [...actions, topicSummary(item.excerpt, sentences)].join(" · ");
}
