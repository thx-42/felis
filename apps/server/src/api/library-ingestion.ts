import { ingestionSchema, setIngestionSchema } from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import {
  countToClassify,
  ingestionModeOf,
  librariesToIngest,
  saveIngestionMode,
} from "../documents/ingestion.ts";
import { releaseDocuments } from "../documents/reading-queue.ts";
import { AppError } from "../errors.ts";
import { isPeopleAdmin } from "../people/card-access.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:ws/library/ingestion";

/**
 * When new files are classified. The mode is the workspace's; a member counts
 * and releases the shared library and their own agent's, nobody else's.
 */
export function libraryIngestionRoutes(db: Database, dataDir: string) {
  const sessionOf = (context: Context<SessionEnv>) => {
    const workspaceId = context.req.param("ws") ?? "";
    const { userId } = context.var;
    const member = requireMember(db, userId, workspaceId);
    return {
      workspaceId,
      admin: isPeopleAdmin(db, workspaceId, member.id),
      mine: librariesToIngest(db, workspaceId, userId),
    };
  };
  const state = (session: ReturnType<typeof sessionOf>) =>
    ingestionSchema.parse({
      mode: ingestionModeOf(db, session.workspaceId),
      waiting: countToClassify(db, session.mine),
      canChange: session.admin,
    });
  return new Hono<SessionEnv>()
    .get(base, (context) => context.json(state(sessionOf(context))))
    .put(base, jsonBody(setIngestionSchema), (context) => {
      const session = sessionOf(context);
      if (!session.admin) {
        throw new AppError("FORBIDDEN", "api:errors.ingestionAdminOnly");
      }
      const { mode } = context.req.valid("json");
      saveIngestionMode(db, session.workspaceId, mode);
      // Automatic again: what was held goes now, in every library.
      if (mode === "auto") {
        for (const target of librariesToIngest(db, session.workspaceId)) {
          releaseDocuments({ db, dataDir }, target, ["waiting"]);
        }
      }
      return context.json(state(session));
    })
    .post(`${base}/run`, (context) => {
      const session = sessionOf(context);
      for (const target of session.mine) {
        releaseDocuments({ db, dataDir }, target, ["waiting", "unclassified"]);
      }
      return context.json(state(session));
    });
}
