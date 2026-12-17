import { channelOf } from "@felis/shared";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { createLiveHub } from "./live.ts";
import { pruneDevtoolsBlobs } from "./prune.ts";
import { createDevtoolsRecorder } from "./recorder.ts";

/** Only a nightly records its model calls and serves its devtools (D-276). */
export function nightlyDevtools(version: string, db: Database, logger: Logger) {
  if (channelOf(version) !== "nightly") return {};
  const pruned = pruneDevtoolsBlobs(db);
  if (pruned > 0)
    logger.info({ pruned }, "Devtools texts no step uses removed");
  const live = createLiveHub();
  return {
    recorder: createDevtoolsRecorder(db, logger, live),
    api: { version, live },
  };
}
