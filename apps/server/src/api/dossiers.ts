import { dossierEventSchema, dossierReportSchema } from "@felis/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { dossierEvent } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { today } from "../library/document-note.ts";
import { dossierReport } from "../library/dossier-analysis.ts";
import { visibleEvents } from "../library/dossier-store.ts";
import { requireRight } from "../roles/role-guard.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const review = z.discriminatedUnion("decision", [
  z.object({ decision: z.enum(["confirm", "reject"]) }),
  z.object({ decision: z.literal("correct"), event: dossierEventSchema }),
]);

export function dossierRoutes(db: Database, dataDir: string) {
  const path = "/workspaces/:ws/library/dossiers";
  return new Hono<SessionEnv>()
    .get(path, async (c) => {
      const target = c.req.param("ws");
      requireMember(db, c.var.userId, target);
      const entries = await visibleEvents({ db, dataDir, target }, "all");
      return c.json(dossierReportSchema.parse(dossierReport(entries, today())));
    })
    .put(`${path}/:id`, jsonBody(review), (c) => {
      const target = c.req.param("ws");
      requireRight(db, c.var.userId, target, "workspace");
      const input = c.req.valid("json");
      const result = db
        .update(dossierEvent)
        .set({
          decision: input.decision,
          decidedBy: c.var.userId,
          decidedAt: new Date(),
          confirmed: input.decision !== "reject",
          ...(input.decision === "correct"
            ? {
                payload: sql`json_set(${JSON.stringify(input.event)},'$.evidence',${dossierEvent.payload}->>'evidence','$.confidence',${dossierEvent.payload}->>'confidence')`,
              }
            : {}),
        })
        .where(
          and(
            inArray(dossierEvent.libraryKey, [target, `feed:${target}`]),
            eq(dossierEvent.id, c.req.param("id")),
          ),
        )
        .run();
      if (!result.changes)
        throw new AppError("NOT_FOUND", "api:errors.notFound");
      return c.body(null, 204);
    });
}
