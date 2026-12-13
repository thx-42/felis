import type { ArtifactVisibility } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";

/** How a visibility is kept: `room` is the room of its conversation. */
export function stored(
  db: Pick<Database, "select">,
  visibility: ArtifactVisibility,
  threadId: string | null,
) {
  if (visibility !== "room") return { visibility, roomId: null };
  const place =
    threadId === null
      ? undefined
      : db
          .select({ roomId: thread.channelId })
          .from(thread)
          .where(eq(thread.id, threadId))
          .get();
  if (!place) throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  return { visibility: "workspace" as const, roomId: place.roomId };
}
