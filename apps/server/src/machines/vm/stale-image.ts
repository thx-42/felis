import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../../db/database.ts";
import { machine } from "../../db/schema.ts";
import type { VmProvider } from "./provider.ts";

/**
 * Deletes the image an earlier sleep left once its server woke. A failure
 * keeps it noted, to try again after the next sleep's fresh image.
 */
export async function removeStaleImage(
  deps: { db: Database; logger?: Logger | undefined },
  provider: Pick<VmProvider, "removeImage">,
  machineId: string,
): Promise<void> {
  const row = deps.db
    .select({ staleImageId: machine.staleImageId })
    .from(machine)
    .where(eq(machine.id, machineId))
    .get();
  if (!row?.staleImageId) return;
  try {
    await provider.removeImage(row.staleImageId);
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
