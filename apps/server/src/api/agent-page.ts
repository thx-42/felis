import { agentPageSchema } from "@felis/shared";
import { Hono } from "hono";
import { readAgentFile } from "../agents/agent-store.ts";
import { loadAgentForUser } from "../agents/create-agent.ts";
import { reachOf, readsAsMember } from "../artifacts/access.ts";
import { agentPageStats, pageArtifactOf } from "../artifacts/agent-page.ts";
import { getArtifact } from "../artifacts/artifact-store.ts";
import type { Database } from "../db/database.ts";
import type { SessionEnv } from "./session.ts";

/**
 * An agent's page as its sheet's reader sees it: the artifact only when it
 * may read it, never telling anyone else one exists.
 */
export function agentPageRoutes(db: Database) {
  return new Hono<SessionEnv>().get("/agents/:id/page", async (context) => {
    const row = loadAgentForUser(
      db,
      context.var.userId,
      context.req.param("id"),
    );
    const file = await readAgentFile(row.filePath);
    const linked = pageArtifactOf(db, row.id);
    const artifact = linked === undefined ? undefined : getArtifact(db, linked);
    const readable =
      artifact !== undefined &&
      readsAsMember(reachOf(db, artifact, context.var.userId));
    return context.json(
      agentPageSchema.parse({
        artifactId: readable ? artifact.id : null,
        title: file.header.title ?? "",
        stats: agentPageStats(db, row),
      }),
    );
  });
}
