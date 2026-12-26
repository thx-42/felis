import type { Logger } from "pino";
import { purgeExpiredTrash } from "../library/trash.ts";
import { sweepDocumentTrash } from "../library/trash-folder.ts";

const everyMs = 3_600_000;

/** What the server tidies at start-up, then every hour. */
export function startHousekeeping({
  runs,
  dataDir,
  backups,
  logger,
}: {
  runs: { expireAsks(): void };
  dataDir: string;
  backups: { runIfDue(): Promise<void> };
  logger: Pick<Logger, "warn">;
}): void {
  const tidy = () => {
    // A role's ask nobody answers is refused after a week (D-298).
    runs.expireAsks();
    purgeExpiredTrash(dataDir).catch((err: unknown) => {
      logger.warn({ err }, "library trash not purged");
    });
    sweepDocumentTrash(dataDir).catch((err: unknown) => {
      logger.warn({ err }, "document trash not purged");
    });
  };
  tidy();
  setInterval(() => {
    tidy();
    // Never at start-up: the machine has enough to do.
    backups.runIfDue().catch((err: unknown) => {
      logger.warn({ err }, "Instance not backed up: next try in an hour");
    });
  }, everyMs).unref();
}
