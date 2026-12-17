import { channelOf } from "@felis/shared";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { createDevtoolsRecorder } from "./recorder.ts";

/** Only a nightly records its model calls and serves its devtools (D-276). */
export function nightlyDevtools(version: string, db: Database, logger: Logger) {
  if (channelOf(version) !== "nightly") return {};
  return { recorder: createDevtoolsRecorder(db, logger), api: { version } };
}
