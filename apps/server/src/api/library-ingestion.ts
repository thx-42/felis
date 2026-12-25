import { ingestionSchema } from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { countToClassify, librariesToIngest } from "../documents/ingestion.ts";
import { releaseDocuments } from "../documents/reading-queue.ts";
import { requireMember, type SessionEnv } from "./session.ts";

const base = "/workspaces/:ws/library/ingestion";

/**
 * The files left to classify, and asking for them again. A member counts and
 * releases the shared library and their own agent's, nobody else's.
 */
export function libraryIngestionRoutes(db: Database, dataDir: string) {
  const sessionOf = (context: Context<SessionEnv>) => {
    const workspaceId = context.req.param("ws") ?? "";
    const { userId } = context.var;
    requireMember(db, userId, workspaceId);
    return { mine: librariesToIngest(db, workspaceId, userId) };
  };
  const state = (session: ReturnType<typeof sessionOf>) =>
    ingestionSchema.parse({
      waiting: countToClassify(db, session.mine),
    });
  return new Hono<SessionEnv>()
    .get(base, (context) => context.json(state(sessionOf(context))))
    .post(`${base}/run`, (context) => {
      const session = sessionOf(context);
      for (const target of session.mine) {
        releaseDocuments({ db, dataDir }, target, ["waiting", "unclassified"]);
      }
      return context.json(state(session));
    });
}
