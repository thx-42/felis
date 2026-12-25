import type { Logger } from "pino";
import { createBackups } from "./backups.ts";
import { createExports } from "./export.ts";

/** What the server keeps of itself every night, and gives its administrator. */
export function instanceBackups({
  dataDir,
  vaultKey,
  logger,
}: {
  dataDir: string;
  vaultKey: Buffer;
  logger: Pick<Logger, "warn" | "info">;
}) {
  const backups = createBackups({ dataDir, logger });
  return { backups, exports: createExports({ backups, vaultKey, logger }) };
}

export type InstanceBackups = ReturnType<typeof instanceBackups>;
