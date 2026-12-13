import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";
import type { Database } from "../db/database.ts";
import { dockerSource } from "./docker-source.ts";
import { createHold } from "./hold.ts";
import { createUpdates } from "./service.ts";
import { noUpdates } from "./source.ts";

/** felis's own updates, when a spawner and a place for releases are known. */
export function prepareUpdates(input: {
  db: Database;
  dataDir: string;
  version: string;
  releasesUrl: string | undefined;
  link: Pick<SpawnerLink, "connected" | "request"> | undefined;
  logger: Logger;
}) {
  const { db, dataDir, logger, link, releasesUrl } = input;
  const hold = createHold();
  const updates = createUpdates({
    db,
    dataDir,
    current: input.version,
    source: link && releasesUrl ? dockerSource(link, releasesUrl) : noUpdates,
    hold,
    logger,
  });
  return { hold, updates };
}
