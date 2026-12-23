import type { Logger } from "pino";
import { purgeExpiredTrash } from "../library/trash.ts";

const everyMs = 3_600_000;

/** What the server tidies at start-up, then every hour. */
export function startHousekeeping({
  runs,
  dataDir,
  logger,
}: {
  runs: { expireAsks(): void };
  dataDir: string;
  logger: Pick<Logger, "warn">;
}): void {
  const tidy = () => {
    // A role's ask nobody answers is refused after a week (D-298).
    runs.expireAsks();
    purgeExpiredTrash(dataDir).catch((err: unknown) => {
      logger.warn({ err }, "library trash not purged");
    });
  };
  tidy();
  setInterval(tidy, everyMs).unref();
}
