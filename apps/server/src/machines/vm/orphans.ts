import type { Logger } from "pino";
import type { VmProvider } from "./provider.ts";

/**
 * Removes a server the provider may have made even though creating it looked
 * like a failure (lost reply, timeout): it would bill untracked otherwise.
 * Looks it up by the unique name felis gave it; errors are logged, never
 * thrown over the original failure.
 */
export async function removeOrphan(
  provider: Pick<VmProvider, "find" | "remove">,
  input: {
    name: string;
    externalId?: string | undefined;
    machineId?: string | undefined;
    logger?: Logger | undefined;
  },
): Promise<void> {
  try {
    const externalId =
      input.externalId ?? (await provider.find?.(input.name))?.externalId;
    if (externalId === undefined) return;
    await provider.remove(externalId);
    input.logger?.warn(
      { externalId, machineId: input.machineId },
      "Removed a server left behind by a failed creation",
    );
  } catch (error) {
    input.logger?.error(
      { err: error, name: input.name, machineId: input.machineId },
      "A server left behind by a failed creation could not be removed: it still bills",
    );
  }
}
