import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";
import type { Database } from "../db/database.ts";
import { appSource, parentPort } from "./app-source.ts";
import { dockerSource } from "./docker-source.ts";
import { createHold } from "./hold.ts";
import { createUpdates } from "./service.ts";
import { noUpdates, type UpdateSource } from "./source.ts";

type Where = {
  releasesUrl: string | undefined;
  updatedBy: "docker" | "app";
  link: Pick<SpawnerLink, "connected" | "request"> | undefined;
};

function sourceOf({ releasesUrl, updatedBy, link }: Where): UpdateSource {
  if (updatedBy === "app") {
    const port = parentPort();
    return port === undefined ? noUpdates : appSource(port);
  }
  return link && releasesUrl ? dockerSource(link, releasesUrl) : noUpdates;
}

/** felis's own updates, when a spawner and a place for releases are known. */
export function prepareUpdates(
  input: Where & {
    db: Database;
    dataDir: string;
    version: string;
    logger: Logger;
  },
) {
  const { db, dataDir, logger } = input;
  const hold = createHold();
  const updates = createUpdates({
    db,
    dataDir,
    current: input.version,
    source: sourceOf(input),
    hold,
    logger,
  });
  return { hold, updates };
}
