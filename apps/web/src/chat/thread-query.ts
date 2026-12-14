import { threadStateSchema } from "@felis/shared";
import { api } from "../lib/api.ts";

/** A thread's messages, as the server has them now. */
export function threadQuery(threadId: string) {
  return {
    queryKey: ["thread", threadId] as const,
    queryFn: () =>
      api(
        `/api/threads/${encodeURIComponent(threadId)}/messages`,
        threadStateSchema,
      ),
  };
}
