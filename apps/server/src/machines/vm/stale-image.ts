import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../../db/database.ts";
import { machine } from "../../db/schema.ts";
import type { VmProvider } from "./provider.ts";

/** The image still to delete at the provider, if any. */
export function staleImageOf(db: Database, machineId: string): string | null {
  const row = db
    .select({ staleImageId: machine.staleImageId })
    .from(machine)
    .where(eq(machine.id, machineId))
    .get();
  return row?.staleImageId ?? null;
}

/**
 * Deletes the image an earlier sleep left once its server woke. A failure
 * keeps it noted, to try again after the next sleep's fresh image.
 */
export async function removeStaleImage(
  deps: { db: Database; logger?: Logger | undefined },
  provider: Pick<VmProvider, "removeImage">,
  machineId: string,
): Promise<void> {
  const imageId = staleImageOf(deps.db, machineId);
  if (imageId === null) return;
  try {
    await provider.removeImage(imageId);
    deps.db
      .update(machine)
      .set({ staleImageId: null })
      .where(eq(machine.id, machineId))
      .run();
  } catch (error) {
    deps.logger?.warn(
      { err: error, machineId },
      "An old machine image could not be deleted: retrying after the next sleep",
    );
  }
}
