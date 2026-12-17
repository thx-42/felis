import { channelOf, fromSources } from "@felis/shared";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { pruneDevtoolsBlobs } from "./prune.ts";
import { createDevtoolsRecorder } from "./recorder.ts";

/**
 * Only a nightly, or felis run from its sources, records its model calls and
 * serves its devtools (D-276, D-278).
 */
export function nightlyDevtools(version: string, db: Database, logger: Logger) {
  if (channelOf(version) !== "nightly" && !fromSources(version)) return {};
  const pruned = pruneDevtoolsBlobs(db);
  if (pruned > 0)
    logger.info({ pruned }, "Devtools texts no step uses removed");
  return { recorder: createDevtoolsRecorder(db, logger), api: { version } };
}
